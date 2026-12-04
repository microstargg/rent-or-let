import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { db } from "@/lib/db";
import { agencyEq } from "@/lib/db/agency-scope";
import { inspections } from "@/lib/db/schema";
import { getInspectionById } from "@/lib/db/queries";
import { attachDocumentToTicket, createTicket } from "@/lib/db/queries/tickets";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { CONDITION_LABELS, FLAG_LABELS, parseInspectionReport } from "@/lib/inspections/report";
import { getPrivateDocument, privateDocumentId, privateFileUrl } from "@/lib/storage/uploads";

const bodySchema = z.object({
  room: z.number().int().min(0),
  element: z.number().int().min(0),
  /** Room and item names the phone saw, so a reordered report can't raise the wrong repair. */
  room_name: z.string(),
  element_name: z.string(),
});

const TYPE_LABEL: Record<string, string> = { move_in: "check-in", interim: "inspection", move_out: "check-out" };

/** Raise a repair from a flagged inspection item, with its notes and photos. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const parsed = await parseJsonBody(request, bodySchema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;

  const row = await getInspectionById(id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const meta = (row.inspection.meta && typeof row.inspection.meta === "object" ? row.inspection.meta : {}) as Record<string, unknown>;
  const report = parseInspectionReport(meta);
  const room = report.rooms[body.room];
  const el = room?.elements[body.element];
  if (!room || !el || room.name !== body.room_name || el.name !== body.element_name) {
    return NextResponse.json({ error: "That item has changed. Save the inspection and try again." }, { status: 409 });
  }
  if (el.flag?.ticketId) return NextResponse.json({ ticketId: el.flag.ticketId, existing: true });

  const when = (row.inspection.completedAt ?? row.inspection.scheduledAt ?? new Date()).toLocaleDateString("en-GB");
  const flagLabel = el.flag ? FLAG_LABELS[el.flag.type] : "Needs repair";
  const ticket = await createTicket({
    branchId: row.inspection.branchId,
    propertyId: row.inspection.propertyId,
    tenancyId: row.inspection.tenancyId,
    reportedByType: "staff",
    reportedById: session.user.id,
    source: "inspection",
    summary: `${room.name}: ${el.name}`.slice(0, 200),
    description: [
      `${flagLabel} (found at the ${TYPE_LABEL[row.inspection.type] ?? "inspection"} on ${when}).`,
      el.checked ? `Condition: ${CONDITION_LABELS[el.condition]}.` : null,
      el.notes ? `Notes: ${el.notes}` : null,
      el.flag?.responsible ? `Responsible: ${el.flag.responsible}.` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    locationArea: room.name,
    category: el.flag?.type === "cleaning" ? "cleaning" : null,
  });
  if (!ticket) return NextResponse.json({ error: "Could not create the repair" }, { status: 500 });

  // Same stored files, recorded against the repair so whoever can see the repair can see them.
  const photoUrls = el.photoUrls.flatMap((u) => [el.photoNotes[u]?.markedUrl, u]).filter((u): u is string => Boolean(u));
  for (const url of photoUrls.slice(0, 12)) {
    const docId = privateDocumentId(url);
    const doc = docId ? await getPrivateDocument(docId) : null;
    if (!doc) continue;
    const newId = randomUUID();
    await attachDocumentToTicket({
      id: newId,
      branchId: row.inspection.branchId,
      ticketId: ticket.id,
      url: privateFileUrl(newId),
      filename: doc.filename ?? "photo.jpg",
      kind: "photo",
      meta: { ...(doc.meta as Record<string, unknown>), from_inspection: id },
    });
  }

  // Remember the repair on the item so it isn't raised twice.
  const fresh = await getInspectionById(id);
  const freshMeta = (fresh?.inspection.meta && typeof fresh.inspection.meta === "object" ? fresh.inspection.meta : meta) as Record<string, unknown>;
  const freshReport = parseInspectionReport(freshMeta);
  const target = freshReport.rooms[body.room]?.elements[body.element];
  if (target) {
    target.flag = { ...(target.flag ?? { type: "repair", responsible: "landlord" }), ticketId: ticket.id };
    await db
      .update(inspections)
      .set({ meta: { ...freshMeta, report: freshReport } })
      .where(and(eq(inspections.id, id), agencyEq(inspections.agencyId)));
  }

  await logActivity(actorOf(session), {
    entityType: "ticket",
    entityId: ticket.id,
    propertyId: row.inspection.propertyId,
    tenancyId: row.inspection.tenancyId,
    branchId: row.inspection.branchId,
    action: "ticket_from_inspection",
    summary: `Repair raised from ${TYPE_LABEL[row.inspection.type] ?? "inspection"}: ${room.name}, ${el.name}`,
  });

  return NextResponse.json({ ticketId: ticket.id }, { status: 201 });
}
