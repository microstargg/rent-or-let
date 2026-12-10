import { NextResponse } from "next/server";
import { z } from "zod";
import { getTenant } from "@repo/config/server";
import { requireAdminApi, sessionHasStaffArea } from "@/lib/api-auth";
import { createNotice, endTenancy } from "@/lib/db/queries";
import {
  addGuarantor,
  addJointTenant,
  createTenancyAgreement,
  getTenancyDetail,
  recordRightToRent,
  removeTenancyParty,
  saveDepositReturn,
  setTenancyJson,
} from "@/lib/db/queries/tenancy";
import type { PaymentPlan } from "@/lib/finance/arrears";
import { parseJsonBody } from "@/lib/api-validation";
import { checkSection8, getGround } from "@/lib/tenancy/section8";
import { getAppUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { logAgreementEvent } from "@/lib/db/queries/agreement-events";
import { getDefaultBranch, getTenancyById, updateBranchSettings } from "@/lib/db/queries";
import { listTenancyContacts, setMoveOutStep, setTenancyEndDate } from "@/lib/db/queries/tenancy";
import { parseUtilityNotices, utilityNotice } from "@/lib/tenancy/utility-notices";
import { formatCurrency } from "@/lib/utils";
import { RENT_FREQUENCIES, londonToday, rentPeriodLabel } from "@/lib/finance/rent-schedule";
import { saveRentSchedule } from "@/lib/db/queries/rent-schedule";
import { raiseRentInvoices } from "@/lib/operations/rent/generate-invoices";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("end") }),
  z.object({ action: z.literal("add_joint_tenant"), renter_id: z.string().uuid() }),
  z.object({
    action: z.literal("add_guarantor"),
    full_name: z.string().trim().min(2).max(120),
    email: z.string().email().optional().nullable(),
    phone: z.string().max(40).optional().nullable(),
    address: z.string().max(300).optional().nullable(),
    guarantees_renter_id: z.string().uuid().optional().nullable(),
  }),
  z.object({ action: z.literal("remove_party"), party_id: z.string().uuid() }),
  z.object({
    action: z.literal("right_to_rent"),
    renter_id: z.string().uuid(),
    checked_at: isoDate,
    method: z.enum(["manual", "share_code", "idsp"]),
    expires_at: isoDate.optional().nullable(),
    share_code: z.string().trim().max(20).optional().nullable(),
  }),
  z.object({
    action: z.literal("deposit_return"),
    deductions: z
      .array(z.object({ reason: z.string().max(200), amount: z.number().min(0) }))
      .max(30)
      .optional(),
    status: z.enum(["proposed", "agreed", "disputed", "paid"]).optional(),
    notes: z.string().max(2000).optional().nullable(),
    dispute: z
      .object({
        scheme_case_ref: z.string().max(80).optional(),
        outcome: z.string().max(500).optional(),
        resolved: z.boolean().optional(),
      })
      .optional()
      .nullable(),
  }),
  z.object({
    action: z.literal("section_8"),
    grounds: z.array(z.string()).min(1).max(10),
    details: z.string().max(4000).optional().nullable(),
    acknowledge_warnings: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("payment_plan"),
    instalment: z.number().positive().max(100000).optional(),
    start_date: isoDate.optional(),
    notes: z.string().max(1000).optional().nullable(),
    cancel: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("utility_notice"),
    kind: z.enum(["move_in", "move_out"]),
    date: isoDate,
    recipients: z
      .array(z.object({ name: z.string().max(80), email: z.string().email() }))
      .max(8)
      .default([]),
    meters: z
      .array(z.object({ type: z.string().max(30), reading: z.string().max(40) }))
      .max(6)
      .optional(),
    forwarding_address: z.string().max(400).optional().nullable(),
    save_contacts: z.boolean().optional(),
  }),
  z.object({ action: z.literal("apply_credit") }),
  z.object({
    action: z.literal("rent_schedule"),
    frequency: z.enum(RENT_FREQUENCIES),
    /** The next date rent is due on the new schedule. */
    from: isoDate,
    rent_amount: z.number().positive().max(1000000),
  }),
  z.object({
    action: z.literal("refund_credit"),
    amount: z.number().positive().max(1000000),
    paid_on: isoDate,
    reference: z.string().trim().max(80).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("opening_balance"),
    /** null clears it. */
    kind: z.enum(["arrears", "credit"]).nullable(),
    amount: z.number().min(0).max(1000000).optional(),
    as_of: isoDate.optional(),
    note: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("move_out_step"),
    step: z.enum([
      "start",
      "meters",
      "utilities",
      "forwarding_address",
      "keys",
      "relist",
    ]),
    done: z.boolean(),
  }),
  z.object({
    action: z.literal("send_agreement"),
    additional_terms: z.string().max(8000).optional().nullable(),
    email_links: z.boolean().optional(),
  }),
]);

/** Tenancy actions that change money: only staff with Finance access. */
const FINANCE_ACTIONS = new Set<string>(["payment_plan", "apply_credit", "refund_credit", "opening_balance", "rent_schedule"]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAdminApi();
  if (error) return error;

  const { id } = await params;
  const parsed = await parseJsonBody(request, actionSchema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  if (FINANCE_ACTIONS.has(body.action) && !(await sessionHasStaffArea(session, "finance"))) {
    return NextResponse.json(
      { error: "Changing rent, credit or arrears plans needs Finance access. Ask an agency admin." },
      { status: 403 }
    );
  }

  const actor = actorOf(session);
  let propertyId: string | null | undefined;
  const log = async (action: string, summary: string, meta?: Record<string, unknown>) => {
    if (propertyId === undefined) propertyId = (await getTenancyById(id))?.tenancy.propertyId ?? null;
    await logActivity(actor, { entityType: "tenancy", entityId: id, tenancyId: id, propertyId, action, summary, meta });
  };

  switch (body.action) {
    case "move_out_step": {
      const result = await setMoveOutStep(id, body.step, body.done, actor?.name ?? null);
      if (!result) return NextResponse.json({ error: "Tenancy not found" }, { status: 404 });
      if (body.step === "start") await log("move_out_started", "Move-out checklist started");
      else await log("move_out_step", `Move-out: ${body.step.replaceAll("_", " ")} ${body.done ? "ticked" : "unticked"}`);
      return NextResponse.json(result);
    }

    case "end": {
      const ended = await endTenancy(id);
      await log("tenancy_ended", "Tenancy ended");
      return NextResponse.json(ended);
    }

    case "add_joint_tenant": {
      const result = await addJointTenant(id, body.renter_id);
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
      await log("joint_tenant_added", "Joint tenant added", { renterId: body.renter_id });
      return NextResponse.json(result.row, { status: 201 });
    }

    case "add_guarantor": {
      const row = await addGuarantor(id, {
        fullName: body.full_name,
        email: body.email,
        phone: body.phone,
        address: body.address,
        guaranteesRenterId: body.guarantees_renter_id,
      });
      if (!row) return NextResponse.json({ error: "Tenancy not found" }, { status: 404 });
      await log("guarantor_added", `Guarantor added: ${body.full_name}`);
      return NextResponse.json(row, { status: 201 });
    }

    case "remove_party": {
      const row = await removeTenancyParty(id, body.party_id);
      if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
      await log("party_removed", `${row.role === "guarantor" ? "Guarantor" : "Joint tenant"} removed${row.fullName ? `: ${row.fullName}` : ""}`);
      return NextResponse.json({ ok: true });
    }

    case "right_to_rent": {
      if (body.expires_at && body.expires_at <= body.checked_at) {
        return NextResponse.json({ error: "Expiry must be after the check date" }, { status: 400 });
      }
      const row = await recordRightToRent(id, body.renter_id, {
        checkedAt: body.checked_at,
        method: body.method,
        expiresAt: body.expires_at,
        shareCode: body.share_code,
      });
      if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
      await log("right_to_rent", `Right to Rent check recorded (${body.method.replace("_", " ")})${body.expires_at ? `, follow-up due ${body.expires_at}` : ""}`);
      return NextResponse.json(row);
    }

    case "deposit_return": {
      const result = await saveDepositReturn(id, {
        deductions: body.deductions,
        status: body.status,
        notes: body.notes,
        dispute: body.dispute
          ? {
              schemeCaseRef: body.dispute.scheme_case_ref,
              outcome: body.dispute.outcome,
              resolved: body.dispute.resolved,
            }
          : undefined,
      });
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
      await log("deposit_return", `Deposit return saved${body.status ? ` (${body.status})` : ""}`);
      return NextResponse.json(result.depositReturn);
    }

    case "section_8": {
      const detail = await getTenancyDetail(id);
      if (!detail) return NextResponse.json({ error: "Tenancy not found" }, { status: 404 });
      const today = new Date().toISOString().slice(0, 10);
      const check = checkSection8({
        grounds: body.grounds,
        serveDate: today,
        tenancyStart: detail.tenancy.startDate,
        arrears: detail.overdue,
        monthlyRent: Number(detail.tenancy.rentAmount),
        depositAmount: detail.tenancy.depositAmount ? Number(detail.tenancy.depositAmount) : null,
        depositProtected: Boolean(detail.tenancy.depositProtectionRef),
      });
      if (check.errors.length) {
        return NextResponse.json({ error: check.errors.join(" "), check }, { status: 422 });
      }
      if (check.warnings.length && !body.acknowledge_warnings) {
        return NextResponse.json({ needsAck: true, check }, { status: 409 });
      }
      const groundLines = body.grounds
        .map((code) => getGround(code))
        .filter(Boolean)
        .map((g) => `Ground ${g!.code}: ${g!.title}`);
      const notice = await createNotice({
        branchId: detail.tenancy.branchId,
        tenancyId: id,
        type: "section_8",
        effectiveAt: check.earliestDate,
        grounds: [...groundLines, body.details?.trim()].filter(Boolean).join("\n\n"),
        serve: true,
        servedTo: detail.renter.email ?? undefined,
        meta: { grounds: body.grounds, arrearsAtService: detail.overdue, warnings: check.warnings },
      });
      await log("section_8_served", `Section 8 notice served on grounds ${body.grounds.join(", ")}`, { noticeId: notice?.id });
      return NextResponse.json({ notice, check }, { status: 201 });
    }

    case "rent_schedule": {
      const today = londonToday();
      if (body.from < today) {
        return NextResponse.json(
          { error: "Pick today or a later date. Rent already due stays as it is." },
          { status: 400 }
        );
      }
      const before = await getTenancyById(id);
      if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const result = await saveRentSchedule(id, {
        frequency: body.frequency,
        from: body.from,
        rentAmount: body.rent_amount,
        today,
      });
      if (!result) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const branch = await getDefaultBranch();
      const raised = branch ? await raiseRentInvoices(branch.id) : { created: 0 };
      await log(
        "rent_schedule",
        `Rent set to ${formatCurrency(body.rent_amount)} ${rentPeriodLabel(body.frequency)}, next due ${body.from}`,
        {
          from: body.from,
          frequency: body.frequency,
          previousFrequency: before.tenancy.rentFrequency,
          previousRent: Number(before.tenancy.rentAmount),
          removed: result.removed,
          raised: raised.created,
        }
      );
      return NextResponse.json({ ok: true, removed: result.removed });
    }

    case "apply_credit": {
      const { applyTenantCredit } = await import("@/lib/db/queries/tenant-credit");
      // Staff choice: use it against everything already raised, not only what's due today.
      const result = await applyTenantCredit(id, { dueBy: null });
      if (result.applied > 0) {
        await log("credit_applied", `Credit of ${formatCurrency(result.applied)} used against rent`, result);
      }
      return NextResponse.json(result);
    }

    case "refund_credit": {
      const { refundTenantCredit } = await import("@/lib/db/queries/tenant-credit");
      const result = await refundTenantCredit({
        tenancyId: id,
        amount: body.amount,
        paidAt: new Date(`${body.paid_on}T12:00:00.000Z`),
        reference: body.reference,
        note: body.note,
      });
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
      await log("credit_refunded", `Credit of ${formatCurrency(body.amount)} refunded to tenant`, {
        reference: body.reference ?? null,
      });
      return NextResponse.json(result);
    }

    case "opening_balance": {
      const { setOpeningBalance } = await import("@/lib/db/queries/tenant-credit");
      if (body.kind && (!body.amount || !body.as_of)) {
        return NextResponse.json({ error: "Enter the amount and the date it was correct on" }, { status: 400 });
      }
      const result = await setOpeningBalance(
        id,
        body.kind && body.amount && body.as_of
          ? { kind: body.kind, amount: body.amount, asOf: body.as_of, note: body.note }
          : null
      );
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
      await log(
        "opening_balance_set",
        result.opening
          ? `Opening ${result.opening.kind === "arrears" ? "arrears" : "credit"} of ${formatCurrency(result.opening.amount)} as of ${result.opening.asOf}`
          : "Opening balance removed"
      );
      return NextResponse.json(result);
    }

    case "payment_plan": {
      if (body.cancel) {
        const detail = await getTenancyDetail(id);
        const plan = detail?.paymentPlan;
        await setTenancyJson(id, "paymentPlan", plan ? { ...plan, status: "cancelled" } : null);
        if (plan && plan.status === "active") await log("payment_plan_cancelled", "Payment plan cancelled");
        return NextResponse.json({ ok: true });
      }
      if (!body.instalment || !body.start_date) {
        return NextResponse.json({ error: "Instalment and start date are needed" }, { status: 400 });
      }
      const detail = await getTenancyDetail(id);
      if (!detail) return NextResponse.json({ error: "Tenancy not found" }, { status: 404 });
      if (detail.overdue <= 0) {
        return NextResponse.json({ error: "There are no arrears to repay." }, { status: 400 });
      }
      const plan: PaymentPlan = {
        arrearsAtStart: Math.round(detail.overdue * 100) / 100,
        instalment: body.instalment,
        startDate: body.start_date,
        status: "active",
        agreedAt: new Date().toISOString().slice(0, 10),
        notes: body.notes ?? undefined,
      };
      await setTenancyJson(id, "paymentPlan", { ...plan });
      await log("payment_plan_agreed", `Payment plan agreed: ${formatCurrency(plan.instalment)} a month from ${plan.startDate}`);
      return NextResponse.json(plan, { status: 201 });
    }

    case "utility_notice": {
      const tenancy = await getTenancyById(id);
      if (!tenancy) return NextResponse.json({ error: "Tenancy not found" }, { status: 404 });
      const { contacts } = await listTenancyContacts(id);
      const sent: string[] = [];
      const failed: string[] = [];
      for (const r of body.recipients) {
        const msg = utilityNotice({
          kind: body.kind,
          recipient: r.name,
          address: tenancy.property.displayAddress,
          tenants: contacts.map((c) => c.fullName),
          date: body.date,
          meters: body.meters ?? [],
          forwardingAddress: body.forwarding_address,
          agency: getTenant().name,
          agencyEmail: session?.user?.email ?? null,
        });
        const result = await sendEmail({
          to: r.email,
          subject: msg.subject,
          text: msg.text,
          replyTo: session?.user?.email ?? undefined,
        });
        if (result.ok) sent.push(r.email);
        else failed.push(`${r.email}: ${result.error}`);
      }
      if (body.save_contacts && body.recipients.length) {
        const branch = await getDefaultBranch();
        if (branch) await updateBranchSettings(branch.id, { utility_contacts: body.recipients });
      }
      // Emailing is optional: with nobody to email, the date and readings are still saved.
      if (body.recipients.length && !sent.length) {
        return NextResponse.json({ error: failed[0] ?? "Nothing sent", failed }, { status: 400 });
      }
      const meters = (body.meters ?? []).filter((m) => m.reading.trim());
      const forwarding = body.forwarding_address?.trim() || null;
      const notices = parseUtilityNotices(tenancy.tenancy.utilityNotices);
      await setTenancyJson(id, "utilityNotices", {
        ...notices,
        [body.kind]: { sentAt: new Date().toISOString(), date: body.date, to: sent, meters, forwardingAddress: forwarding },
      });
      if (body.kind === "move_out") {
        if (tenancy.tenancy.status !== "ended" && tenancy.tenancy.endDate !== body.date) {
          await setTenancyEndDate(id, body.date);
        }
        const by = actor?.name ?? null;
        await setMoveOutStep(id, "start", true, by);
        if (meters.length) await setMoveOutStep(id, "meters", true, by);
        if (forwarding) await setMoveOutStep(id, "forwarding_address", true, by);
      }
      const label = body.kind === "move_in" ? "Move-in" : "Move-out";
      await log(
        "utility_notice",
        sent.length
          ? `${label} notice sent to ${body.recipients
              .filter((r) => sent.includes(r.email))
              .map((r) => r.name || r.email)
              .join(", ")}`
          : `${label} details saved (date ${body.date}${meters.length ? `, ${meters.length} meter reading${meters.length === 1 ? "" : "s"}` : ""}), not emailed`
      );
      return NextResponse.json({ sent, failed });
    }

    case "send_agreement": {
      const result = await createTenancyAgreement(id, {
        additionalTerms: body.additional_terms,
        agentName: session?.user?.name || getTenant().name,
        agentEmail: session?.user?.email ?? null,
      });
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 404 });
      const base = getAppUrl();
      const links = result.links.map((l) => ({ ...l, url: `${base}/sign/${l.token}` }));
      const emailed: string[] = [];
      if (body.email_links) {
        for (const l of links) {
          if (!l.email || l.role === "agent") continue;
          const sent = await sendEmail({
            to: l.email,
            subject: `Please sign your tenancy agreement`,
            text: `Hi ${l.fullName},\n\nYour tenancy agreement from ${getTenant().name} is ready to read and sign online:\n\n${l.url}\n\nThe link is personal to you, so please don't forward it. Before you sign we'll email you a 6-digit code to confirm it's you, and once everyone has signed you'll get a copy of the signed agreement.\n\n${getTenant().name}`,
          });
          if (sent.ok) emailed.push(l.email);
        }
      }
      await logAgreementEvent({
        agreementId: result.agreementId,
        event: "sent",
        detail: { who: session?.user?.name || session?.user?.email || null, emailed: emailed.length },
      });
      await log(
        "agreement_sent",
        `Tenancy agreement sent for signing${emailed.length ? ` (emailed to ${emailed.length})` : ""}`,
        { agreementId: result.agreementId }
      );
      return NextResponse.json(
        {
          agreementId: result.agreementId,
          links: links.map(({ token: _t, ...rest }) => rest),
          emailed,
        },
        { status: 201 }
      );
    }
  }
}
