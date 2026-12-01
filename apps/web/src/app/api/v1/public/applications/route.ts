import { NextResponse } from "next/server";
import { z } from "zod";
import { bindAgencyFromRequest } from "@/lib/agency";
import { publicCorsPreflight, withPublicCors } from "@/lib/public-cors";
import { insertTenantApplication } from "@/lib/db/queries";
import { getPublicSiteDocument } from "@/lib/db/queries/website";

const applicationSchema = z.object({
  property_id: z.string().uuid().nullable().optional(),
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().min(1),
  employment_status: z.string().min(1),
  annual_income: z.number().nullable().optional(),
  current_address: z.string().min(1),
  move_in_date: z.string().nullable().optional(),
  occupants: z.number().int().min(1).default(1),
  pets: z.boolean().default(false),
  pets_details: z.string().nullable().optional(),
  additional_info: z.string().nullable().optional(),
  /** Answers to the agency's own questions (Website editor › Application form). */
  custom_answers: z
    .array(z.object({ id: z.string().max(40), answer: z.string().max(4000) }))
    .max(20)
    .optional(),
});

/** Keep only answers to questions the agency actually published, labelled from its settings. */
async function labelAnswers(answers: Array<{ id: string; answer: string }> | undefined) {
  if (!answers?.length) return [];
  const { document } = await getPublicSiteDocument("published");
  const questions = document?.applyForm.questions ?? [];
  return answers.flatMap((a) => {
    const q = questions.find((x) => x.id === a.id);
    const answer = a.answer.trim();
    return q && answer ? [{ id: q.id, label: q.label, answer }] : [];
  });
}

export async function OPTIONS(request: Request) {
  const agency = bindAgencyFromRequest(request);
  return publicCorsPreflight(agency, request);
}

export async function POST(request: Request) {
  const agency = bindAgencyFromRequest(request);
  try {
    const body = await request.json();
    const data = applicationSchema.parse(body);

    if (agency.runtime.databaseUrl || process.env.DATABASE_URL) {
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
        customAnswers: await labelAnswers(data.custom_answers),
      });
    }

    return withPublicCors(NextResponse.json({ success: true }), agency, request);
  } catch {
    return withPublicCors(
      NextResponse.json({ error: "Failed to submit application" }, { status: 400 }),
      agency,
      request
    );
  }
}
