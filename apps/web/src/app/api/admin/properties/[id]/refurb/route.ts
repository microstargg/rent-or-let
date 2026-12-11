import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi, sessionHasStaffArea } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { getPropertyById } from "@/lib/db/queries";
import { actorOf } from "@/lib/db/queries/activity";
import {
  addProjectJob,
  createProject,
  deleteProject,
  listProjectsForProperty,
  moveFund,
  recordDecisionByStaff,
  sendProjectToLandlord,
  setFundRule,
  updateProject,
} from "@/lib/refurb/projects";
import { parseFundRule, parseUpfrontTerms } from "@/lib/refurb/fund-rules";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.number().min(0).max(1_000_000);
const projectId = z.string().uuid();
const upfront = z
  .object({ recovery: z.enum(["all", "fixed"]), amount: money.nullable().optional() })
  .nullable()
  .optional();

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    title: z.string().trim().min(1).max(200),
    scope: z.string().max(4000).nullable().optional(),
    budget: money.nullable().optional(),
    target_date: isoDate.nullable().optional(),
    pay_from_fund: z.boolean().optional(),
    upfront,
  }),
  z.object({
    action: z.literal("update"),
    project_id: projectId,
    title: z.string().trim().min(1).max(200).optional(),
    scope: z.string().max(4000).nullable().optional(),
    budget: money.nullable().optional(),
    target_date: isoDate.nullable().optional(),
    pay_from_fund: z.boolean().optional(),
    upfront,
    status: z.enum(["planning", "done", "cancelled"]).optional(),
  }),
  z.object({ action: z.literal("delete"), project_id: projectId }),
  z.object({
    action: z.literal("add_job"),
    project_id: projectId,
    summary: z.string().trim().min(1).max(200),
    description: z.string().max(2000).nullable().optional(),
  }),
  z.object({ action: z.literal("send_to_landlord"), project_id: projectId }),
  z.object({
    action: z.literal("record_decision"),
    project_id: projectId,
    decision: z.enum(["approved", "declined"]),
    note: z.string().max(1000).nullable().optional(),
  }),
  z.object({
    action: z.literal("fund_rule"),
    mode: z.enum(["percent", "fixed", "off"]),
    value: z.number().min(0).max(100_000).optional(),
    target: money.nullable().optional(),
  }),
  z.object({
    action: z.literal("fund_move"),
    direction: z.enum(["in", "out"]),
    amount: z.number().positive().max(1_000_000),
    memo: z.string().max(200).nullable().optional(),
  }),
]);

/** Refurb projects and the landlord's refurb fund, on the property's Repairs tab. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const property = await getPropertyById(id);
  if (!property) return NextResponse.json({ error: "Property not found" }, { status: 404 });
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  // Moving the landlord's refurb fund is Finance.
  if ((body.action === "fund_rule" || body.action === "fund_move") && !(await sessionHasStaffArea(session, "finance"))) {
    return NextResponse.json({ error: "Moving refurb fund money needs Finance access. Ask an agency admin." }, { status: 403 });
  }
  const actor = actorOf(session);

  // Every project action must be on a project of this property.
  if ("project_id" in body) {
    const mine = await listProjectsForProperty(id);
    if (!mine.some((p) => p.id === body.project_id)) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
  }

  switch (body.action) {
    case "create": {
      if (body.upfront && !parseUpfrontTerms(body.upfront)) {
        return NextResponse.json({ error: "Enter how much to take from each rent payment." }, { status: 400 });
      }
      if ((body.pay_from_fund || body.upfront) && !property.landlord_id) {
        return NextResponse.json({ error: "This home has no landlord, so it has no fund." }, { status: 400 });
      }
      const row = await createProject(actor, id, {
        title: body.title,
        scope: body.scope?.trim() || null,
        budget: body.budget ?? null,
        targetDate: body.target_date ?? null,
        payFromFund: body.pay_from_fund ?? false,
        upfront: parseUpfrontTerms(body.upfront),
      });
      return NextResponse.json(row, { status: 201 });
    }
    case "update": {
      const r = await updateProject(body.project_id, {
        ...(body.title !== undefined && { title: body.title }),
        ...(body.scope !== undefined && { scope: body.scope?.trim() || null }),
        ...(body.budget !== undefined && { budget: body.budget }),
        ...(body.target_date !== undefined && { targetDate: body.target_date }),
        ...(body.pay_from_fund !== undefined && { payFromFund: body.pay_from_fund }),
        ...(body.upfront !== undefined && { upfront: parseUpfrontTerms(body.upfront) }),
        ...(body.status !== undefined && { status: body.status }),
      });
      return NextResponse.json(r ?? {});
    }
    case "delete":
      await deleteProject(body.project_id);
      return NextResponse.json({ ok: true });
    case "add_job": {
      const t = await addProjectJob(actor, body.project_id, body.summary, body.description ?? null);
      return t ? NextResponse.json({ ticket_id: t.id }, { status: 201 }) : NextResponse.json({ error: "Couldn't add the job" }, { status: 400 });
    }
    case "send_to_landlord": {
      const r = await sendProjectToLandlord(actor, body.project_id);
      return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 400 });
    }
    case "record_decision":
      await recordDecisionByStaff(actor, body.project_id, body.decision, body.note ?? null);
      return NextResponse.json({ ok: true });
    case "fund_rule": {
      if (body.mode === "off") {
        await setFundRule(actor, id, null);
        return NextResponse.json({ rule: null });
      }
      if (!property.landlord_id) return NextResponse.json({ error: "This home has no landlord." }, { status: 400 });
      const rule = parseFundRule({ mode: body.mode, value: body.value, target: body.target ?? null });
      if (!rule) {
        return NextResponse.json(
          { error: body.mode === "percent" ? "Pick a percentage between 1 and 50." : "Enter an amount." },
          { status: 400 }
        );
      }
      await setFundRule(actor, id, rule);
      return NextResponse.json({ rule });
    }
    case "fund_move": {
      const r = await moveFund(actor, id, body.direction, body.amount, body.memo ?? null);
      return r.ok ? NextResponse.json(r) : NextResponse.json({ error: r.error }, { status: 400 });
    }
  }
}
