import { NextResponse } from "next/server";
import { z } from "zod";
import { getTenant } from "@repo/config/server";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { getInspectionById } from "@/lib/db/queries";
import { listTenancyContacts, saveDepositReturn } from "@/lib/db/queries/tenancy";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { hashReport, newId, updateInspectionSignoff } from "@/lib/db/queries/inspection-signoff";
import { depositLinesFromReport, parseSignoff, REVIEW_DAYS } from "@/lib/inspections/signoff";
import { parseDepositReturn } from "@/lib/tenancy/deposits";
import { savePrivateDocument, UploadTypeError } from "@/lib/storage/uploads";
import { sendEmail } from "@/lib/email/send";
import { getAppUrl } from "@/lib/app-url";
import { requestInfo } from "@/lib/request-info";

const TYPE_LABEL: Record<string, string> = { move_in: "check-in", interim: "inspection", move_out: "check-out" };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("sign_device"),
    role: z.enum(["tenant", "agent"]),
    name: z.string().trim().min(2).max(120),
    renter_id: z.string().uuid().optional(),
    /** Drawn signature as a JPEG data URL. */
    signature: z.string().startsWith("data:image/jpeg;base64,").max(400_000),
  }),
  z.object({ action: z.literal("send_review") }),
  z.object({
    action: z.literal("decide"),
    comment_id: z.string(),
    decision: z.enum(["accepted", "rejected"]),
    reply: z.string().trim().max(1000).optional(),
  }),
  z.object({ action: z.literal("deposit") }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const parsed = await parseJsonBody(request, bodySchema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;

  const row = await getInspectionById(id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!row.inspection.completedAt) {
    return NextResponse.json({ error: "Complete the inspection first." }, { status: 400 });
  }
  const label = TYPE_LABEL[row.inspection.type] ?? "inspection";
  const log = (action: string, summary: string) =>
    logActivity(actorOf(session), {
      entityType: "inspection",
      entityId: id,
      propertyId: row.inspection.propertyId,
      tenancyId: row.inspection.tenancyId,
      branchId: row.inspection.branchId,
      action,
      summary,
    });

  if (body.action === "sign_device") {
    let imageUrl: string;
    try {
      const doc = await savePrivateDocument({
        branchId: row.inspection.branchId,
        entityType: "inspection",
        entityId: id,
        kind: "signature",
        filename: "signature.jpg",
        bytes: new Uint8Array(Buffer.from(body.signature.slice("data:image/jpeg;base64,".length), "base64")),
        folder: `inspections/${id}/signatures`,
      });
      imageUrl = doc.url;
    } catch (err) {
      if (err instanceof UploadTypeError) return NextResponse.json({ error: "That signature didn't save. Try again." }, { status: 400 });
      throw err;
    }
    const { ip, userAgent } = requestInfo(request);
    const reportHash = hashReport(row.inspection.meta);
    const signoff = await updateInspectionSignoff(id, (s) => ({
      ...s,
      signatures: [
        ...s.signatures,
        {
          id: newId(),
          role: body.role,
          name: body.name,
          renterId: body.renter_id,
          method: "device",
          signedAt: new Date().toISOString(),
          imageUrl,
          reportHash,
          ip: ip ?? undefined,
          userAgent: userAgent ?? undefined,
        },
      ],
    }));
    await log("inspection_signed", `${label} report signed on the day by ${body.name} (${body.role})`);
    return NextResponse.json({ signoff });
  }

  if (body.action === "send_review") {
    if (!row.inspection.tenancyId) {
      return NextResponse.json({ error: "This inspection isn't linked to a tenancy, so there's no tenant to send it to." }, { status: 400 });
    }
    const { contacts } = await listTenancyContacts(row.inspection.tenancyId);
    if (!contacts.length) return NextResponse.json({ error: "No tenants found on the tenancy." }, { status: 400 });
    const sentAt = new Date();
    const deadline = new Date(sentAt.getTime() + REVIEW_DAYS * 86_400_000);
    const link = `${getAppUrl()}/portal/inspections/${id}`;
    const agency = getTenant().name;
    let emailed = 0;
    const errors: string[] = [];
    for (const c of contacts) {
      if (!c.email) continue;
      const r = await sendEmail({
        to: c.email,
        subject: `Please check your ${label} report for ${row.property.displayAddress}`,
        text: [
          `Hi ${c.name},`,
          "",
          `Your ${label} report for ${row.property.displayAddress} is ready. It records the condition of the property, room by room, with photos.`,
          "",
          `Please read it and either sign it or add comments by ${deadline.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}. You can add photos of anything we missed.`,
          "",
          "If we don't hear from you by then, we'll take the report as accepted.",
          "",
          `Open your report: ${link}`,
          "",
          agency,
        ].join("\n"),
      });
      if (r.ok) emailed += 1;
      else errors.push(r.error);
    }
    const signoff = await updateInspectionSignoff(id, (s) => ({
      ...s,
      review: {
        sentAt: sentAt.toISOString(),
        deadline: deadline.toISOString(),
        sentTo: contacts.map((c) => ({ renterId: c.renterId, name: c.fullName, email: c.email })),
        reportHash: hashReport(row.inspection.meta),
      },
    }));
    await log("inspection_sent", `${label} report sent to tenants for review (${REVIEW_DAYS} days)`);
    return NextResponse.json({ signoff, emailed, errors: [...new Set(errors)] });
  }

  if (body.action === "decide") {
    const name = session.user.name || session.user.email || "Staff";
    const signoff = await updateInspectionSignoff(id, (s) => ({
      ...s,
      comments: s.comments.map((c) =>
        c.id === body.comment_id
          ? { ...c, decision: body.decision, reply: body.reply || undefined, decidedAt: new Date().toISOString(), decidedBy: name }
          : c
      ),
    }));
    await log("inspection_comment", `Tenant comment on the ${label} report ${body.decision}`);
    return NextResponse.json({ signoff });
  }

  // deposit: send tenant-damage costs to the tenancy's deposit return.
  if (!row.inspection.tenancyId) return NextResponse.json({ error: "No tenancy on this inspection." }, { status: 400 });
  const lines = depositLinesFromReport(row.inspection.meta, label);
  if (!lines.length) return NextResponse.json({ error: "Add a cost to at least one tenant item first." }, { status: 400 });
  const current = parseDepositReturn(row.tenancy?.depositReturn);
  if (current && (current.status === "agreed" || current.status === "paid")) {
    return NextResponse.json({ error: `The deposit return is already ${current.status}.` }, { status: 400 });
  }
  // Replace lines this report sent before; keep anything typed on the tenancy.
  const tag = `(${label} report)`;
  const kept = (current?.deductions ?? []).filter((d) => !d.reason.endsWith(tag));
  const result = await saveDepositReturn(row.inspection.tenancyId, { deductions: [...kept, ...lines], status: "proposed" });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  const signoff = await updateInspectionSignoff(id, (s) => ({ ...s, depositSentAt: new Date().toISOString() }));
  await log("deposit_return", `Deposit deductions from the ${label} report: ${lines.length} line(s)`);
  return NextResponse.json({ signoff: signoff ?? parseSignoff(row.inspection.meta), depositReturn: result.depositReturn });
}
