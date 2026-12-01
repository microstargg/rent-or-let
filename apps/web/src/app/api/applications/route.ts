import { NextResponse } from "next/server";
import { isRateLimited, tooManyRequests } from "@/lib/rate-limit";
import { z } from "zod";
import { bindAgencyFromRequest } from "@/lib/agency";
import { insertTenantApplication } from "@/lib/db/queries";

const applicationSchema = z.object({
  property_id: z.string().uuid().nullable().optional(),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100),
  email: z.string().email().max(254),
  phone: z.string().min(1).max(30),
  employment_status: z.string().min(1).max(100),
  annual_income: z.number().nullable().optional(),
  current_address: z.string().min(1).max(500),
  move_in_date: z.string().max(30).nullable().optional(),
  occupants: z.number().int().min(1).default(1),
  pets: z.boolean().default(false),
  pets_details: z.string().max(2000).nullable().optional(),
  additional_info: z.string().max(5000).nullable().optional(),
});

export async function POST(request: Request) {
  bindAgencyFromRequest(request);
  if (await isRateLimited(request, "application")) return tooManyRequests();
  try {
    const body = await request.json();
    const data = applicationSchema.parse(body);

    if (process.env.DATABASE_URL) {
      await insertTenantApplication({
        propertyId: data.property_id ?? null,
        firstName: data.first_name,
        lastName: data.last_name,
        email: data.email,
        phone: data.phone,
        employmentStatus: data.employment_status,
        annualIncome: data.annual_income ?? null,
        currentAddress: data.current_address,
        moveInDate: data.move_in_date ?? null,
        occupants: data.occupants,
        pets: data.pets,
        petsDetails: data.pets_details ?? null,
        additionalInfo: data.additional_info ?? null,
      });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Failed to submit application" }, { status: 400 });
  }
}
