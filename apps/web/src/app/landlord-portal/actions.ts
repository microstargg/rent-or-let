"use server";

import { revalidatePath } from "next/cache";
import { requireLandlordSession } from "@/lib/auth/server";
import { decideOnQuoteInPortal } from "@/lib/maintenance/landlord-decision";

export async function decideOnQuote(input: {
  workOrderId: string;
  action: "approved" | "declined";
  note?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireLandlordSession();
  if (!ctx) return { ok: false, error: "Please sign in again." };
  if (input.action !== "approved" && input.action !== "declined") return { ok: false, error: "Unknown choice." };
  const { landlord, profile } = ctx.profile;
  const result = await decideOnQuoteInPortal({
    workOrderId: input.workOrderId,
    landlordId: profile.landlordId,
    landlordName: `${landlord.firstName} ${landlord.lastName}`.trim(),
    action: input.action,
    note: input.note,
  });
  revalidatePath("/landlord-portal");
  return result;
}

export async function decideOnRefurb(input: {
  projectId: string;
  action: "approved" | "declined";
  note?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireLandlordSession();
  if (!ctx) return { ok: false, error: "Please sign in again." };
  if (input.action !== "approved" && input.action !== "declined") return { ok: false, error: "Unknown choice." };
  const { landlord, profile } = ctx.profile;
  const { decideOnProjectInPortal } = await import("@/lib/refurb/projects");
  const result = await decideOnProjectInPortal({
    projectId: input.projectId,
    landlordId: profile.landlordId,
    landlordName: `${landlord.firstName} ${landlord.lastName}`.trim(),
    action: input.action,
    note: input.note,
  });
  revalidatePath("/landlord-portal");
  return result;
}
