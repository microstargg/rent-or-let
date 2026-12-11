import { NextResponse } from "next/server";
import { z } from "zod";
import { getTenant } from "@repo/config/server";
import { requireAdminApi } from "@/lib/api-auth";
import { getAppUrl } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import { setupGuideEmailSteps } from "@/lib/setup-guide";
import {
  addStaffMember,
  getStaffProfileById,
  listStaffInvites,
  listStaffProfiles,
  removeStaffInvite,
  removeStaffMember,
  updateStaffAccess,
  updateStaffRole,
} from "@/lib/db/queries";

export async function GET() {
  const { error } = await requireAdminApi();
  if (error) return error;

  const [staff, invites] = await Promise.all([listStaffProfiles(), listStaffInvites()]);
  return NextResponse.json({ staff, invites });
}

/** { finance: false } locks Finance; leave an area out (or true) for access. */
const accessSchema = z.object({ finance: z.boolean().optional(), website: z.boolean().optional() }).strict();

const postSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(1).max(120),
  role: z.enum(["admin", "staff"]).optional(),
  access: accessSchema.optional(),
});

export async function POST(request: Request) {
  const { session, error } = await requireAdminApi();
  if (error) return error;

  const parsed = postSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Name and a valid email are required" }, { status: 400 });
  }
  // Only admins can add another admin, so staff can't promote themselves via an invite.
  if (parsed.data.role === "admin") {
    const me = session?.user?.id ? await getStaffProfileById(session.user.id) : null;
    if (me?.role !== "admin") {
      return NextResponse.json({ error: "Only admins can add an admin" }, { status: 403 });
    }
  }
  const result = await addStaffMember(parsed.data);
  if (result.status !== "invited") return NextResponse.json(result);

  const url = `${getAppUrl()}/accept-staff-invite?token=${result.token}`;
  const agency = getTenant().name;
  const isAdmin = parsed.data.role === "admin";
  const setupGuide = isAdmin
    ? `You're joining as an admin. Once you're in, your dashboard shows a short setup guide to get ${agency} ready:\n\n${setupGuideEmailSteps()}\n\nEach step ticks itself off when it's done, and you can hide the guide at any time.\n\n`
    : "";
  const sent = await sendEmail({
    to: result.invite.email,
    subject: `You've been invited to ${agency} on Let Flow`,
    text: `Hi ${result.invite.fullName},\n\nYou've been invited to join ${agency} on Let Flow.\n\nOpen this link to accept. Sign in or create an account with this email address (${result.invite.email}):\n${url}\n\nThe link works once and expires in 7 days. If you weren't expecting this, you can ignore it.\n\n${setupGuide}${agency}`,
  });
  const { token: _token, ...invite } = result.invite;
  return NextResponse.json({ status: "invited", invite, inviteUrl: url, emailed: sent.ok });
}

/** Only admins can change roles or remove people. */
async function requireTeamAdmin() {
  const { session, error } = await requireAdminApi();
  if (error) return { me: null, error };
  const me = session?.user?.id ? await getStaffProfileById(session.user.id) : null;
  if (me?.role !== "admin") {
    return { me: null, error: NextResponse.json({ error: "Only admins can change the team" }, { status: 403 }) };
  }
  return { me, error: null };
}

const patchSchema = z.union([
  z.object({ id: z.string().min(1), role: z.enum(["admin", "staff"]) }),
  z.object({ id: z.string().min(1), access: accessSchema }),
]);

export async function PATCH(request: Request) {
  const { me, error } = await requireTeamAdmin();
  if (error) return error;
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pick a role" }, { status: 400 });
  if ("access" in parsed.data) {
    const row = await updateStaffAccess(parsed.data.id, parsed.data.access);
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(row);
  }
  const { id, role } = parsed.data;
  if (role === "staff") {
    const admins = (await listStaffProfiles()).filter((s) => s.role === "admin");
    if (admins.length <= 1 && admins[0]?.id === id) {
      return NextResponse.json({ error: "There must be at least one admin" }, { status: 400 });
    }
  }
  if (id === me!.id && role === "staff") {
    return NextResponse.json({ error: "Ask another admin to change your own role" }, { status: 400 });
  }
  const row = await updateStaffRole(id, role);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

const deleteSchema = z.object({ id: z.string().min(1), kind: z.enum(["staff", "invite"]) });

export async function DELETE(request: Request) {
  const { me, error } = await requireTeamAdmin();
  if (error) return error;
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nothing to remove" }, { status: 400 });
  const { id, kind } = parsed.data;
  if (kind === "invite") {
    await removeStaffInvite(id);
    return NextResponse.json({ success: true });
  }
  if (id === me!.id) return NextResponse.json({ error: "You can't remove yourself" }, { status: 400 });
  await removeStaffMember(id);
  return NextResponse.json({ success: true });
}
