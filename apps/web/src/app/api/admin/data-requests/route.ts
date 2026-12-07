import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgencyAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { erasePerson, exportPersonData, findPeople } from "@/lib/data-requests";

/**
 * Subject access and erasure requests, by email address. Admins only.
 * find: who the email matches. export: a JSON file of everything held.
 * erase_preview / erase: what erasing deletes and keeps; erase does it.
 */
export async function POST(request: Request) {
  const { session, error } = await requireAgencyAdminApi("handle data requests");
  if (error) return error;

  const parsed = await parseJsonBody(
    request,
    z.object({
      email: z.string().trim().email("That email doesn't look right"),
      action: z.enum(["find", "export", "erase_preview", "erase"]),
    })
  );
  if (parsed.error) return parsed.error;
  const { email, action } = parsed.data;
  const actor = actorOf(session);

  if (action === "find") {
    const [people, data] = await Promise.all([findPeople(email), exportPersonData(email)]);
    return NextResponse.json({ ...people, counts: data.counts });
  }

  if (action === "export") {
    const data = await exportPersonData(email);
    await logActivity(actor, {
      entityType: "data_request",
      action: "data_request.export",
      summary: `Exported personal data for ${data.email}`,
    });
    const body = JSON.stringify(
      {
        about:
          "Personal data held by the agency, exported for a subject access request. Internal keys and security tokens are left out. Uploaded files (documents, photos) are listed by name; download them from the record and include them in your reply.",
        exported_at: new Date().toISOString(),
        email: data.email,
        counts: data.counts,
        ...data.sections,
      },
      null,
      2
    );
    const safe = data.email.replace(/[^a-z0-9@._-]/gi, "_");
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="personal-data-${safe}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const apply = action === "erase";
  const plan = await erasePerson(email, apply);
  if (apply) {
    await logActivity(actor, {
      entityType: "data_request",
      action: "data_request.erase",
      summary: `Erased personal data for ${plan.email}: ${plan.remove.map((r) => `${r.count} ${r.label.toLowerCase()}`).join(", ") || "nothing to delete"}`,
    });
  }
  return NextResponse.json(plan);
}
