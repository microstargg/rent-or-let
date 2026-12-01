import { NextResponse } from "next/server";
import { isRateLimited, tooManyRequests } from "@/lib/rate-limit";
import { z } from "zod";
import { bindAgencyFromRequest } from "@/lib/agency";
import { publicCorsPreflight, withPublicCors } from "@/lib/public-cors";
import { bookSlot, listOpenSlots } from "@/lib/lettings/viewing-slots";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const bookSchema = z.object({
  slot_id: z.string().regex(UUID),
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(30).optional().nullable(),
  message: z.string().max(5000).optional().nullable(),
  alerts: z.boolean().optional(),
});

export async function OPTIONS(request: Request) {
  const agency = bindAgencyFromRequest(request);
  return publicCorsPreflight(agency, request);
}

/** Open viewing times for one home (the agency website's booking picker). */
export async function GET(request: Request) {
  const agency = bindAgencyFromRequest(request);
  const propertyId = new URL(request.url).searchParams.get("property_id") ?? "";
  if (!UUID.test(propertyId) || !(agency.runtime.databaseUrl || process.env.DATABASE_URL)) {
    return withPublicCors(NextResponse.json({ slots: [] }), agency, request);
  }
  try {
    const slots = await listOpenSlots(propertyId);
    return withPublicCors(NextResponse.json({ slots }), agency, request);
  } catch (err) {
    console.error("[public/viewings] list failed", err);
    return withPublicCors(NextResponse.json({ slots: [] }), agency, request);
  }
}

export async function POST(request: Request) {
  const agency = bindAgencyFromRequest(request);
  if (await isRateLimited(request, "viewing")) return withPublicCors(tooManyRequests(), agency, request);
  const parsed = bookSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return withPublicCors(NextResponse.json({ error: "Please check your details." }, { status: 400 }), agency, request);
  }
  try {
    const d = parsed.data;
    const result = await bookSlot({
      slotId: d.slot_id,
      name: d.name,
      email: d.email,
      phone: d.phone?.trim() || null,
      message: d.message ?? null,
      alerts: Boolean(d.alerts),
    });
    if (!result.ok) {
      return withPublicCors(NextResponse.json({ error: result.error }, { status: result.status }), agency, request);
    }
    return withPublicCors(NextResponse.json({ success: true, when: result.when }, { status: 201 }), agency, request);
  } catch (err) {
    console.error("[public/viewings] booking failed", err);
    return withPublicCors(
      NextResponse.json({ error: "We couldn't book that. Please try again or call us." }, { status: 500 }),
      agency,
      request
    );
  }
}
