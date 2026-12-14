import { NextResponse } from "next/server";
import { PRIVATE_FILE_MAX_BYTES } from "@/lib/storage/private-files";
import { savePrivateDocument, UploadTypeError } from "@/lib/storage/uploads";
import { requireAdminApi } from "@/lib/api-auth";
import {
  updateTicketStatus,
  addTicketMessage,
  createWorkOrder,
  updateWorkOrder,
  getTicketById,
  getDefaultBranch,
  approveWorkOrder,
  completeWorkOrder,
  listWorkOrders,
} from "@/lib/db/queries";
import { assignWorkOrder } from "@/lib/db/queries/notifications";
import { setTicketHazard, syncTicketStatus } from "@/lib/db/queries/tickets";
import { mergeWorkOrderMeta } from "@/lib/maintenance/landlord-decision";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { HAZARD_STEPS, hazardForTicket, type HazardState } from "@/lib/tickets/hazard";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAdminApi();
  if (error) return error;

  const { id } = await params;
  const branch = await getDefaultBranch();
  if (!branch) {
    return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "Missing file" }, { status: 400 });
    if (file.size > PRIVATE_FILE_MAX_BYTES) {
      return NextResponse.json({ error: "That file is too big. The limit is 4 MB." }, { status: 413 });
    }
    const ticket = await getTicketById(id);
    if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });
    let doc;
    try {
      doc = await savePrivateDocument({
        branchId: branch.id,
        entityType: "ticket",
        entityId: ticket.ticket.id,
        kind: file.type.startsWith("image/") ? "photo" : "document",
        filename: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
        folder: `tickets/${ticket.ticket.id}`,
      });
    } catch (err) {
      if (err instanceof UploadTypeError) return NextResponse.json({ error: err.message }, { status: 400 });
      throw err;
    }
    return NextResponse.json(doc);
  }

  const body = await request.json();

  const ticketLog = async (action: string, summary: string) => {
    const t = await getTicketById(id);
    if (!t) return;
    await logActivity(actorOf(session), {
      entityType: "ticket",
      entityId: id,
      propertyId: t.ticket.propertyId,
      tenancyId: t.ticket.tenancyId,
      branchId: branch.id,
      action,
      summary: `${t.ticket.summary}: ${summary}`,
    });
  };

  // Status follows the jobs. By hand you can only close, cancel or reopen.
  if (typeof body.status === "string") {
    const actions: Record<string, string> = { completed: "closed", cancelled: "cancelled", open: "reopened" };
    if (!actions[body.status]) return NextResponse.json({ error: "Unknown status" }, { status: 400 });
    await updateTicketStatus(id, body.status);
    if (body.status === "open") await syncTicketStatus(id);
    await ticketLog("ticket_status", actions[body.status]);
    return NextResponse.json({ success: true });
  }

  if (body.hazard && typeof body.hazard === "object") {
    const h = body.hazard as {
      action?: "start" | "level" | "step" | "undo" | "stop";
      level?: "significant" | "emergency";
      step?: string;
      at?: string;
      aware_at?: string;
    };
    const t = await getTicketById(id);
    if (!t) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    const current = hazardForTicket(t.ticket);
    const at = (v?: string) => {
      const d = v ? new Date(v) : new Date();
      return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 60_000 ? null : d.toISOString();
    };
    const stepLabel = HAZARD_STEPS.find((s) => s.key === h.step)?.label;

    if (h.action === "stop") {
      await setTicketHazard(id, null);
      await ticketLog("hazard_stopped", "hazard clock stopped");
      return NextResponse.json({ ok: true });
    }
    if (h.action === "start" || h.action === "level") {
      const level = h.level === "emergency" ? "emergency" : "significant";
      const awareAt = (h.aware_at ? at(h.aware_at) : null) ?? current?.awareAt ?? t.ticket.createdAt.toISOString();
      const next: HazardState = { ...(current ?? { awareAt }), level, awareAt };
      await setTicketHazard(id, { ...next });
      await ticketLog("hazard_level", `treated as ${level === "emergency" ? "an emergency" : "a significant"} hazard`);
      return NextResponse.json(next);
    }
    if ((h.action === "step" || h.action === "undo") && current && stepLabel) {
      const when = h.action === "undo" ? null : at(h.at);
      if (h.action === "step" && !when) {
        return NextResponse.json({ error: "Pick a date that isn't in the future" }, { status: 400 });
      }
      const next = { ...current, [h.step as string]: when };
      await setTicketHazard(id, next);
      await ticketLog("hazard_step", h.action === "undo" ? `"${stepLabel}" marked not done` : `"${stepLabel}" done`);
      return NextResponse.json(next);
    }
    return NextResponse.json({ error: "Unknown hazard action" }, { status: 400 });
  }

  if (typeof body.message === "string" && body.message.trim()) {
    await addTicketMessage({
      branchId: branch.id,
      ticketId: id,
      senderType: "staff",
      body: body.message.trim(),
      // Internal notes stay off the tenant portal.
      channel: body.internal === true ? "internal" : "portal",
    });
    if (body.internal === true) return NextResponse.json({ success: true });
    // Tenants rarely open the portal, so updates also go by email. Replies come back onto the repair.
    const { emailTenantUpdate } = await import("@/lib/maintenance/repair-emails");
    const emailed = await emailTenantUpdate(id, body.message.trim()).catch((err) => {
      console.error("[tickets] tenant update email failed", err);
      return { sent: false as const, reason: "error" };
    });
    return NextResponse.json({ success: true, emailed: emailed.sent });
  }

  if (body.work_order) {
    const wo = body.work_order as {
      action?: string;
      id?: string;
      contractor_id?: string | null;
      assignee_staff_id?: string | null;
      status?: string;
      scheduled_for?: string | null;
      cost_estimate?: number | null;
      final_cost?: number | null;
      client_charge?: number | null;
      doer?: "staff" | "contractor";
      note?: string;
    };
    const jobOnTicket = async (jobId: string) =>
      (await listWorkOrders({ ticketId: id })).find((r) => r.workOrder.id === jobId) ?? null;
    const note = typeof wo.note === "string" ? wo.note.trim().slice(0, 2000) : "";

    if (wo.action === "create") {
      const staffJob = wo.doer === "staff";
      if (staffJob && !wo.assignee_staff_id) {
        return NextResponse.json({ error: "Pick who's doing it" }, { status: 400 });
      }
      const row = await createWorkOrder({
        branchId: branch.id,
        ticketId: id,
        contractorId: staffJob ? null : wo.contractor_id,
        doer: staffJob ? "staff" : "contractor",
        // A contractor job is overseen by whoever sends it, unless they pick someone else.
        assigneeStaffId: wo.assignee_staff_id || (staffJob ? null : session?.user.id ?? null),
        scheduledFor: wo.scheduled_for ? new Date(wo.scheduled_for) : null,
        costEstimate: wo.cost_estimate,
        clientCharge: wo.client_charge,
      }, session?.user.id);
      return NextResponse.json(row);
    }

    // Switch a job between a member of staff and a contractor.
    if (wo.action === "set_doer" && wo.id) {
      const job = await jobOnTicket(wo.id);
      if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      if (wo.doer === "staff") {
        if (!wo.assignee_staff_id) return NextResponse.json({ error: "Pick who's doing it" }, { status: 400 });
        if (job.workOrder.contractorId) {
          await updateWorkOrder(wo.id, { contractorId: null, status: "draft" }, { notifyContractor: false });
        }
        await mergeWorkOrderMeta(wo.id, { doer: "staff" });
        await assignWorkOrder(wo.id, wo.assignee_staff_id, session?.user.id);
      } else {
        await mergeWorkOrderMeta(wo.id, { doer: "contractor" });
        if (wo.contractor_id) await updateWorkOrder(wo.id, { contractorId: wo.contractor_id });
        if (wo.assignee_staff_id !== undefined) {
          await assignWorkOrder(wo.id, wo.assignee_staff_id || null, session?.user.id);
        }
      }
      await syncTicketStatus(id);
      await ticketLog("job_doer", wo.doer === "staff" ? "job given to a member of staff" : "job given to a contractor");
      return NextResponse.json({ ok: true });
    }

    // The overseer checked a contractor's "done" and it isn't: back to the contractor.
    if (wo.action === "not_done" && wo.id) {
      const job = await jobOnTicket(wo.id);
      if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      await mergeWorkOrderMeta(wo.id, {
        contractor_response: { action: "not_done", at: new Date().toISOString(), note: note || null, by: session?.user.id ?? null },
      });
      const { emailContractorJob } = await import("@/lib/maintenance/repair-emails");
      const sent = job.workOrder.contractorId
        ? await emailContractorJob(wo.id, { kind: "not_done", note: note || undefined }).catch(() => ({ sent: false as const }))
        : { sent: false as const };
      await addTicketMessage({
        branchId: branch.id,
        ticketId: id,
        senderType: "staff",
        body: `Checked: not finished yet.${note ? ` ${note}` : ""}${job.contractorName ? ` Sent back to ${job.contractorName}.` : ""}`,
        channel: "internal",
      });
      await syncTicketStatus(id);
      await ticketLog("job_not_done", "checked, sent back to the contractor");
      return NextResponse.json({ ok: true, emailed: sent.sent });
    }

    // A member of staff did the job themselves.
    if (wo.action === "staff_done" && wo.id) {
      const job = await jobOnTicket(wo.id);
      if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      const cost = typeof wo.final_cost === "number" && Number.isFinite(wo.final_cost) && wo.final_cost >= 0 ? wo.final_cost : 0;
      if (note) {
        await addTicketMessage({
          branchId: branch.id,
          ticketId: id,
          senderType: "staff",
            body: `Job done: ${note}`,
          channel: "internal",
        });
      }
      const result = await completeWorkOrder(wo.id, cost, wo.client_charge ?? null);
      await ticketLog("job_done", "job done by staff");
      return NextResponse.json(result);
    }

    // Hand a job back so someone else can pick it up.
    if (wo.action === "hand_back" && wo.id) {
      const job = await jobOnTicket(wo.id);
      if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      await assignWorkOrder(wo.id, null, session?.user.id);
      await addTicketMessage({
        branchId: branch.id,
        ticketId: id,
        senderType: "staff",
        body: `Can't do this job.${note ? ` ${note}` : ""} It's back in Not assigned.`,
        channel: "internal",
      });
      await ticketLog("job_hand_back", "job handed back");
      return NextResponse.json({ ok: true });
    }

    if (wo.action === "cancel" && wo.id) {
      const job = await jobOnTicket(wo.id);
      if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      const result = await updateWorkOrder(wo.id, { status: "cancelled" }, { notifyContractor: false });
      await ticketLog("job_cancelled", "job cancelled");
      return NextResponse.json(result);
    }

    if (wo.action === "assign" && wo.id) {
      const row = await assignWorkOrder(wo.id, wo.assignee_staff_id || null, session?.user.id);
      if (!row) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      return NextResponse.json(row);
    }

    // Pick or change the contractor. The new contractor is emailed the job.
    if (wo.action === "set_contractor" && wo.id) {
      const result = await updateWorkOrder(wo.id, { contractorId: wo.contractor_id || null });
      if (!result) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      await ticketLog("job_contractor", wo.contractor_id ? "contractor changed" : "contractor removed");
      return NextResponse.json(result);
    }

    // Book or move the visit. The contractor gets an updated job email.
    if (wo.action === "schedule" && wo.id) {
      const result = await updateWorkOrder(wo.id, {
        scheduledFor: wo.scheduled_for ? new Date(wo.scheduled_for) : null,
      });
      if (!result) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      return NextResponse.json(result);
    }

    if (wo.action === "resend" && wo.id) {
      const { emailContractorJob } = await import("@/lib/maintenance/repair-emails");
      const result = await emailContractorJob(wo.id, { kind: "updated" });
      return NextResponse.json(result, { status: result.sent ? 200 : 400 });
    }

    if (wo.action === "approve" && wo.id) {
      const result = await approveWorkOrder(wo.id);
      return NextResponse.json(result);
    }

    if (wo.action === "complete" && wo.id && wo.final_cost != null) {
      const result = await completeWorkOrder(wo.id, wo.final_cost, wo.client_charge);
      return NextResponse.json(result);
    }

    // From a quote or invoice the AI read and the person checked. Only the amounts change.
    if (wo.action === "set_costs" && wo.id) {
      const [job] = await listWorkOrders({ ticketId: id }).then((rows) => rows.filter((r) => r.workOrder.id === wo.id));
      if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
      if (job.workOrder.status === "completed" || job.workOrder.status === "cancelled") {
        return NextResponse.json({ error: "This job is finished, so its costs can't change here." }, { status: 409 });
      }
      const ok = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1_000_000;
      if (wo.cost_estimate !== undefined && !ok(wo.cost_estimate)) return NextResponse.json({ error: "Check the amount" }, { status: 400 });
      if (wo.final_cost !== undefined && !ok(wo.final_cost)) return NextResponse.json({ error: "Check the amount" }, { status: 400 });
      const result = await updateWorkOrder(
        wo.id,
        {
          ...(wo.cost_estimate !== undefined && { costEstimate: wo.cost_estimate }),
          ...(wo.final_cost !== undefined && { finalCost: wo.final_cost }),
        },
        { notifyContractor: false }
      );
      await ticketLog(
        "job_costs",
        wo.cost_estimate !== undefined ? `quote set to £${wo.cost_estimate} from a document` : `contractor cost set to £${wo.final_cost} from a document`
      );
      return NextResponse.json(result);
    }

    if (wo.action === "update" && wo.id) {
      const result = await updateWorkOrder(wo.id, {
        contractorId: wo.contractor_id,
        status: wo.status,
        scheduledFor: wo.scheduled_for ? new Date(wo.scheduled_for) : null,
        costEstimate: wo.cost_estimate,
        finalCost: wo.final_cost,
        clientCharge: wo.client_charge,
      });
      return NextResponse.json(result);
    }
  }

  const ticket = await getTicketById(id);
  return NextResponse.json(ticket);
}
