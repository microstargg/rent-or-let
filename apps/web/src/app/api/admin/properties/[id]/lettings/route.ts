import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { getPropertyById } from "@/lib/db/queries";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { addSlots, deleteSlot } from "@/lib/lettings/viewing-slots";
import { sendAlertsForProperty } from "@/lib/lettings/applicant-matching";

/** Viewings & keys tab: open viewing times for the website, and emailing matching applicants. */
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_slots"),
    starts: z.array(z.string().datetime()).min(1).max(20),
    capacity: z.number().int().min(1).max(20).optional(),
  }),
  z.object({ action: z.literal("delete_slot"), slot_id: z.string().uuid() }),
  z.object({ action: z.literal("send_alerts") }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const property = await getPropertyById(id);
  if (!property) return NextResponse.json({ error: "Property not found" }, { status: 404 });
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;

  if (body.action === "add_slots") {
    const now = Date.now();
    const starts = body.starts.map((s) => new Date(s)).filter((d) => d.getTime() > now);
    if (!starts.length) return NextResponse.json({ error: "Pick a time in the future." }, { status: 400 });
    const rows = (await addSlots({ propertyId: id, starts, capacity: body.capacity ?? 1 })) ?? [];
    if (rows.length) {
      await logActivity(actorOf(session), {
        branchId: property.branch_id,
        entityType: "property",
        entityId: id,
        propertyId: id,
        action: "viewing_slots_added",
        summary: `${rows.length} viewing time${rows.length === 1 ? "" : "s"} opened for online booking`,
      });
    }
    return NextResponse.json({ added: rows.length }, { status: 201 });
  }

  if (body.action === "delete_slot") {
    await deleteSlot(body.slot_id);
    return NextResponse.json({ ok: true });
  }

  const result = await sendAlertsForProperty(actorOf(session), id);
  if (!result) return NextResponse.json({ error: "Property not found" }, { status: 404 });
  return NextResponse.json(result);
}
