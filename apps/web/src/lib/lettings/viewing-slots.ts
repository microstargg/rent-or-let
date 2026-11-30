import { and, asc, eq, gte, inArray, ne, or, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, currentAgencyId, ensureAgency } from "@/lib/db/agency-scope";
import { properties, viewingSlots, viewings } from "@/lib/db/schema";
import { insertEnquiry } from "@/lib/db/queries";
import { createViewing } from "@/lib/db/queries/lettings";
import { notifyStaff } from "@/lib/db/queries/notifications";
import { logActivity, type Actor } from "@/lib/db/queries/activity";
import { sendViewingConfirmation } from "./viewing-messages";
import { viewingWhen } from "./viewings";
import { criteriaFromProperty } from "./applicant-match";

/** Applicants can't book a slot that starts within this many hours. */
const MIN_NOTICE_HOURS = 2;

export interface SlotRow {
  id: string;
  startsAt: Date;
  capacity: number;
  booked: number;
}

async function bookedCounts(propertyId: string, starts: Date[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (!starts.length) return out;
  const rows = await db
    .select({ at: viewings.scheduledAt })
    .from(viewings)
    .where(
      and(
        agencyEq(viewings.agencyId),
        eq(viewings.propertyId, propertyId),
        inArray(viewings.scheduledAt, starts),
        or(isNull(viewings.outcome), ne(viewings.outcome, "cancelled"))
      )
    );
  for (const r of rows) out.set(r.at.getTime(), (out.get(r.at.getTime()) ?? 0) + 1);
  return out;
}

/** Upcoming slots for the property's Viewings tab, with how many are booked. */
export async function listSlotsForProperty(propertyId: string, from = new Date()): Promise<SlotRow[]> {
  await ensureAgency();
  const slots = await db
    .select()
    .from(viewingSlots)
    .where(and(agencyEq(viewingSlots.agencyId), eq(viewingSlots.propertyId, propertyId), gte(viewingSlots.startsAt, from)))
    .orderBy(asc(viewingSlots.startsAt));
  const counts = await bookedCounts(propertyId, slots.map((s) => s.startsAt));
  return slots.map((s) => ({ id: s.id, startsAt: s.startsAt, capacity: s.capacity, booked: counts.get(s.startsAt.getTime()) ?? 0 }));
}

/** What the website offers: future slots with room left, only while the home is available. */
export async function listOpenSlots(propertyId: string): Promise<{ id: string; starts_at: string; label: string }[]> {
  await ensureAgency();
  const [p] = await db
    .select({ status: properties.status })
    .from(properties)
    .where(and(eq(properties.id, propertyId), agencyEq(properties.agencyId)))
    .limit(1);
  if (!p || p.status !== "available") return [];
  const slots = await listSlotsForProperty(propertyId, new Date(Date.now() + MIN_NOTICE_HOURS * 3_600_000));
  return slots
    .filter((s) => s.booked < s.capacity)
    .slice(0, 30)
    .map((s) => ({ id: s.id, starts_at: s.startsAt.toISOString(), label: viewingWhen(s.startsAt) }));
}

/** Staff open one or more times on a day, e.g. three 20-minute slots from 4pm. */
export async function addSlots(input: {
  propertyId: string;
  starts: Date[];
  capacity: number;
}) {
  await ensureAgency();
  const [p] = await db
    .select({ branchId: properties.branchId })
    .from(properties)
    .where(and(eq(properties.id, input.propertyId), agencyEq(properties.agencyId)))
    .limit(1);
  if (!p) return null;
  const existing = await listSlotsForProperty(input.propertyId, new Date(0));
  const taken = new Set(existing.map((s) => s.startsAt.getTime()));
  const fresh = input.starts.filter((d) => !taken.has(d.getTime()));
  if (!fresh.length) return [];
  return db
    .insert(viewingSlots)
    .values(
      fresh.map((startsAt) => ({
        agencyId: currentAgencyId(),
        branchId: p.branchId,
        propertyId: input.propertyId,
        startsAt,
        capacity: Math.max(1, Math.min(20, input.capacity)),
      }))
    )
    .returning();
}

export async function deleteSlot(id: string) {
  await ensureAgency();
  await db.delete(viewingSlots).where(and(eq(viewingSlots.id, id), agencyEq(viewingSlots.agencyId)));
}

export type BookResult =
  | { ok: true; viewingId: string; when: string }
  | { ok: false; error: string; status: number };

/** Website booking: creates the enquiry and the viewing, confirms to the viewer and tells the office. */
export async function bookSlot(input: {
  slotId: string;
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  alerts: boolean;
}): Promise<BookResult> {
  await ensureAgency();
  const [row] = await db
    .select({ slot: viewingSlots, property: properties })
    .from(viewingSlots)
    .innerJoin(properties, eq(viewingSlots.propertyId, properties.id))
    .where(and(eq(viewingSlots.id, input.slotId), agencyEq(viewingSlots.agencyId)))
    .limit(1);
  if (!row) return { ok: false, error: "That time is no longer available.", status: 404 };
  const open = await listOpenSlots(row.property.id);
  if (!open.some((s) => s.id === row.slot.id)) {
    return { ok: false, error: "Sorry, that time has just been taken. Please pick another.", status: 409 };
  }
  const enquiry = await insertEnquiry({
    propertyId: row.property.id,
    name: input.name,
    email: input.email,
    phone: input.phone,
    message: input.message?.trim() || "Booked a viewing online.",
    source: "website",
    criteria: criteriaFromProperty(row.property, input.alerts),
  });
  const viewing = await createViewing({
    branchId: row.property.branchId,
    propertyId: row.property.id,
    enquiryId: enquiry?.id ?? null,
    scheduledAt: row.slot.startsAt,
    notes: "Booked on the website",
    attendeeName: input.name,
    attendeeEmail: input.email,
    attendeePhone: input.phone,
  });
  const when = viewingWhen(row.slot.startsAt);
  await logActivity(null as Actor | null, {
    entityType: "viewing",
    entityId: viewing.id,
    propertyId: row.property.id,
    branchId: row.property.branchId,
    action: "viewing_booked",
    summary: `${input.name} booked a viewing online for ${when}`,
    meta: { via: "website" },
  }).catch(() => null);
  await sendViewingConfirmation(viewing.id).catch(() => null);
  await notifyStaff(
    "everyone",
    {
      type: "viewing_booked",
      title: `Viewing booked online: ${row.property.displayAddress}`,
      body: `${input.name}, ${when}`,
      href: `/properties/${row.property.id}?tab=viewings`,
      dedupeKey: `viewing_booked:${viewing.id}`,
    },
    { instantEmail: true }
  );
  return { ok: true, viewingId: viewing.id, when };
}
