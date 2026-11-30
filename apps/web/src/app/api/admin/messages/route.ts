import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { getBranchWithSettings, getDefaultBranch, updateBranchSettings } from "@/lib/db/queries";
import { actorOf } from "@/lib/db/queries/activity";
import { AUDIENCES, listRecipients, sendBulkMessage, type Audience } from "@/lib/messaging/bulk";
import { isOutboundEmailConfigured } from "@/lib/email/send";

const audiences = AUDIENCES.map((a) => a.value) as [Audience, ...Audience[]];

/** How many people a message would reach, before sending. */
export async function GET(request: Request) {
  const { error } = await requireAdminApi();
  if (error) return error;
  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json({ count: 0, withEmail: 0 });
  const sp = new URL(request.url).searchParams;
  const audience = sp.get("audience") as Audience;
  if (!audiences.includes(audience)) return NextResponse.json({ error: "Pick who to send to" }, { status: 400 });
  const list = await listRecipients(branch.id, audience, { propertyId: sp.get("property_id"), postcode: sp.get("postcode") });
  return NextResponse.json({
    count: list.length,
    withEmail: list.filter((r) => r.email).length,
    names: list.slice(0, 8).map((r) => r.firstName),
  });
}

const sendSchema = z.object({
  action: z.literal("send"),
  audience: z.enum(audiences),
  property_id: z.string().uuid().nullable().optional(),
  postcode: z.string().max(40).nullable().optional(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000),
  sms: z.boolean().optional(),
  save_template_as: z.string().trim().max(80).nullable().optional(),
});
const templateSchema = z.object({ action: z.literal("delete_template"), id: z.string() });
const schema = z.discriminatedUnion("action", [sendSchema, templateSchema]);

export async function POST(request: Request) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  const full = await getBranchWithSettings(branch.id);
  const templates = full?.settings.message_templates ?? [];

  if (body.action === "delete_template") {
    await updateBranchSettings(branch.id, { ...(full?.settings ?? {}), message_templates: templates.filter((t) => t.id !== body.id) });
    return NextResponse.json({ ok: true });
  }

  if (!isOutboundEmailConfigured()) {
    return NextResponse.json({ error: "Email isn't set up for this agency yet, so nothing was sent." }, { status: 400 });
  }
  const recipients = await listRecipients(branch.id, body.audience, { propertyId: body.property_id, postcode: body.postcode });
  if (!recipients.length) return NextResponse.json({ error: "Nobody matches that group." }, { status: 400 });
  if (recipients.length > 500) return NextResponse.json({ error: "That's over 500 people. Narrow the group first." }, { status: 400 });

  if (body.save_template_as) {
    const next = [
      ...templates.filter((t) => t.name !== body.save_template_as),
      { id: randomUUID(), name: body.save_template_as, subject: body.subject, body: body.body },
    ].slice(-30);
    await updateBranchSettings(branch.id, { ...(full?.settings ?? {}), message_templates: next });
  }

  const result = await sendBulkMessage({
    branchId: branch.id,
    recipients,
    subject: body.subject,
    body: body.body,
    sms: Boolean(body.sms),
    actor: actorOf(session),
  });
  return NextResponse.json({ ...result, total: recipients.length });
}
