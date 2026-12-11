"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_INVITE_ACCESS,
  STAFF_AREAS,
  parseStaffAccess,
  type StaffAccess,
  type StaffArea,
} from "@/lib/staff-access";

type StaffRow = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  access?: unknown;
};

type InviteRow = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  access?: unknown;
};

const ALL_AREAS = STAFF_AREAS.map((a) => a.id);

/** Every area as true/false, for checkboxes and the API. */
function fullAccess(raw: unknown, areas: readonly StaffArea[]): Record<StaffArea, boolean> {
  const locked = parseStaffAccess(raw);
  return Object.fromEntries(areas.map((a) => [a, locked[a] !== false])) as Record<StaffArea, boolean>;
}

function accessSummary(role: string, raw: unknown, areas: readonly StaffArea[]): string {
  if (role === "admin") return "everything";
  const on = fullAccess(raw, areas);
  const labels = STAFF_AREAS.filter((a) => areas.includes(a.id) && on[a.id]).map((a) => a.label);
  return labels.length ? `everyday work + ${labels.join(", ")}` : "everyday work only";
}

export function StaffTeamClient({
  staff: initialStaff,
  invites: initialInvites,
  currentUserId,
  canManage = false,
  areas = STAFF_AREAS.map((a) => a.id),
}: {
  staff: StaffRow[];
  invites: InviteRow[];
  currentUserId?: string | null;
  /** Admins can change roles and remove people. */
  canManage?: boolean;
  /** Locked areas to show ticks for (Website only when the editor is on). */
  areas?: StaffArea[];
}) {
  const [staff, setStaff] = useState(initialStaff);
  const [invites, setInvites] = useState(initialInvites);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"admin" | "staff">("staff");
  const [newAccess, setNewAccess] = useState(() => fullAccess(DEFAULT_INVITE_ACCESS, areas));
  const areaInfo = STAFF_AREAS.filter((a) => areas.includes(a.id));
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  async function change(method: "PATCH" | "DELETE", body: Record<string, unknown>) {
    setRowError(null);
    const res = await fetch("/api/admin/staff", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setRowError(data.error ?? "That didn't work");
    setConfirming(null);
    await refresh();
  }

  async function refresh() {
    const res = await fetch("/api/admin/staff");
    const data = await res.json();
    if (Array.isArray(data.staff)) setStaff(data.staff);
    if (Array.isArray(data.invites)) setInvites(data.invites);
  }

  async function addMember() {
    setLoading(true);
    setMessage(null);
    const res = await fetch("/api/admin/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, fullName, role, access: role === "admin" ? undefined : (newAccess as StaffAccess) }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setMessage(data.error ?? "Could not add staff");
      return;
    }
    if (data.status === "already_staff") setMessage("That email is already staff on this agency.");
    else if (data.status === "added") {
      setMessage("Added. They can sign in on this subdomain with the same Google account.");
      setEmail("");
      setFullName("");
    } else if (data.status === "invited") {
      setMessage(
        data.emailed
          ? `Invite emailed. The link works once and expires in 7 days. You can also send them this link: ${data.inviteUrl}`
          : `Invite saved, but the email didn't send. Send them this link (it works once and expires in 7 days): ${data.inviteUrl}`
      );
      setEmail("");
      setFullName("");
    }
    await refresh();
  }

  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">Team</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Everyone who can sign in to this agency. Admins can open everything and change the team. For staff, untick an
        area to lock it: it leaves their menu and they can&apos;t open it.
      </p>

      {(staff.length > 0 || invites.length > 0) && (
        <ul className="mt-3 divide-y rounded-lg border text-sm">
          {staff.map((row) => {
            const isMe = row.id === currentUserId;
            const key = `staff:${row.id}`;
            return (
              <li key={key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {row.fullName}
                    {isMe && <span className="font-normal text-muted-foreground"> (you)</span>}
                  </p>
                  <p className="break-all text-xs text-muted-foreground">{row.email}</p>
                  {row.role === "admin" || !canManage ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">Access: {accessSummary(row.role, row.access, areas)}</p>
                  ) : (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                      {areaInfo.map((area) => {
                        // All areas, so a hidden one (Website with the editor off) keeps its setting.
                        const current = fullAccess(row.access, ALL_AREAS);
                        return (
                          <label key={area.id} className="flex items-center gap-1.5 text-xs" title={area.description}>
                            <input
                              type="checkbox"
                              className="h-4 w-4"
                              checked={current[area.id]}
                              onChange={(e) =>
                                change("PATCH", { id: row.id, access: { ...current, [area.id]: e.target.checked } })
                              }
                            />
                            {area.label}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {canManage && !isMe ? (
                    <select
                      aria-label={`Role for ${row.fullName}`}
                      value={row.role}
                      onChange={(e) => change("PATCH", { id: row.id, role: e.target.value })}
                      className="h-8 rounded-md border bg-background px-2 text-sm"
                    >
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  ) : (
                    <span className="text-muted-foreground">{row.role === "admin" ? "Admin" : "Staff"}</span>
                  )}
                  {canManage && !isMe &&
                    (confirming === key ? (
                      <>
                        <Button type="button" size="sm" variant="destructive" onClick={() => change("DELETE", { id: row.id, kind: "staff" })}>
                          Remove
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                          Keep
                        </Button>
                      </>
                    ) : (
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(key)}>
                        Remove
                      </Button>
                    ))}
                </div>
              </li>
            );
          })}
          {invites.map((row) => (
            <li key={`invite:${row.id}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="font-medium">{row.fullName}</p>
                <p className="break-all text-xs text-muted-foreground">{row.email} · invited, not accepted yet</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Access: {accessSummary(row.role, row.access, areas)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">{row.role === "admin" ? "Admin" : "Staff"}</span>
                {canManage && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => change("DELETE", { id: row.id, kind: "invite" })}>
                    Cancel invite
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {rowError && <p className="mt-2 text-sm text-red-600">{rowError}</p>}

      <h3 className="mt-5 text-sm font-semibold">Add someone</h3>
      <div className="mt-2 space-y-3">
        <div>
          <Label htmlFor="staff_full_name">Name</Label>
          <Input
            id="staff_full_name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="staff_email">Email</Label>
          <Input
            id="staff_email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="staff_role">Role</Label>
          <select
            id="staff_role"
            value={role}
            onChange={(e) => setRole(e.target.value as "admin" | "staff")}
            className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="staff">Staff</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        {role === "staff" && areaInfo.length > 0 && (
          <fieldset>
            <legend className="text-sm font-medium">Access</legend>
            <div className="mt-1 space-y-2">
              {areaInfo.map((area) => (
                <label key={area.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4"
                    checked={newAccess[area.id]}
                    onChange={(e) => setNewAccess({ ...newAccess, [area.id]: e.target.checked })}
                  />
                  <span>
                    {area.label}
                    <span className="block text-xs text-muted-foreground">{area.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Button type="button" size="sm" onClick={addMember} disabled={loading || !email || !fullName}>
          Add to this agency
        </Button>
        {message && <p className="break-all text-sm text-muted-foreground">{message}</p>}
      </div>
    </section>
  );
}
