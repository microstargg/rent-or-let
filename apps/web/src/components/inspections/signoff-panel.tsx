"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Input } from "@/components/ui/input";
import { flaggedItems } from "@/lib/inspections/report";
import { signoffLabel, signoffStatus, type InspectionSignoff } from "@/lib/inspections/signoff";
import type { InspectionSync } from "./use-inspection-sync";
import { Chip } from "./parts";

export interface SignoffTenant {
  renterId: string;
  name: string;
}

async function post(inspectionId: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/admin/inspections/${inspectionId}/signoff`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "That didn't work. Try again.");
  return data as { signoff?: InspectionSignoff; emailed?: number; errors?: string[] };
}

/** Finger signature on a white background, exported as a JPEG. */
function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const drawn = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#101418";
  }, []);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function clear() {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
    drawn.current = false;
    onChange(null);
  }

  return (
    <div className="relative">
      <canvas
        ref={canvas}
        aria-label="Sign here"
        className="h-36 w-full touch-none rounded-lg border-2 border-dashed bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = pos(e);
        }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const ctx = canvas.current?.getContext("2d");
          const p = pos(e);
          if (!ctx) return;
          ctx.beginPath();
          ctx.moveTo(last.current.x, last.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          last.current = p;
          drawn.current = true;
        }}
        onPointerUp={() => {
          last.current = null;
          if (drawn.current) onChange(canvas.current?.toDataURL("image/jpeg", 0.8) ?? null);
        }}
      />
      <span className="pointer-events-none absolute bottom-2 left-3 text-xs text-muted-foreground">Sign above the line</span>
      <button type="button" onClick={clear} aria-label="Clear signature" className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-muted">
        <Eraser className="h-4 w-4" />
      </button>
    </div>
  );
}

export function SignoffPanel({
  sync,
  inspectionId,
  initial,
  tenants,
  hasTenancy,
  isCheckOut,
  completed,
}: {
  sync: InspectionSync;
  inspectionId: string;
  initial: InspectionSignoff;
  tenants: SignoffTenant[];
  hasTenancy: boolean;
  isCheckOut: boolean;
  completed: boolean;
}) {
  const [signoff, setSignoff] = useState(initial);
  const [signing, setSigning] = useState(false);
  const [who, setWho] = useState<string>(tenants[0]?.renterId ?? "other");
  const [name, setName] = useState(tenants[0]?.name ?? "");
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [costText, setCostText] = useState<Record<string, string>>({});

  if (!completed) {
    return (
      <section className="rounded-xl border p-3">
        <p className="font-semibold">Sign-off</p>
        <p className="text-sm text-muted-foreground">Complete the inspection, then the tenant can sign here or get a link to check it.</p>
      </section>
    );
  }

  const status = signoffStatus(signoff);

  async function run(key: string, body: Record<string, unknown>, done?: (d: Awaited<ReturnType<typeof post>>) => string | null) {
    setBusy(key);
    setMsg(null);
    try {
      const data = await post(inspectionId, body);
      if (data.signoff) setSignoff(data.signoff);
      setMsg(done ? done(data) : null);
      return true;
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "That didn't work.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  const tenantItems = flaggedItems(sync.report).filter(
    (f) => f.flag.responsible === "tenant" && (f.flag.type === "tenant_damage" || f.flag.type === "cleaning")
  );
  const depositTotal = tenantItems.reduce((s, f) => s + (f.flag.cost ?? 0), 0);

  return (
    <>
      <section className="space-y-3 rounded-xl border p-3">
        <div>
          <p className="font-semibold">Sign-off</p>
          <p className={`text-sm ${status.kind === "signed" || status.kind === "accepted_no_reply" ? "font-medium text-green-800" : "text-muted-foreground"}`}>
            {signoffLabel(status)}
          </p>
        </div>

        {signoff.signatures.length > 0 && (
          <ul className="space-y-1 text-sm">
            {signoff.signatures.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                {s.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.imageUrl} alt={`Signature of ${s.name}`} className="h-8 w-20 rounded border bg-white object-contain" />
                )}
                <span>
                  {s.name} ({s.role}) · {new Date(s.signedAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}
                  {s.method === "portal" ? " · in their portal" : " · on the day"}
                </span>
              </li>
            ))}
          </ul>
        )}

        {signing ? (
          <div className="space-y-2 rounded-lg bg-muted/40 p-2.5">
            {tenants.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tenants.map((t) => (
                  <Chip
                    key={t.renterId}
                    on={who === t.renterId}
                    onClick={() => {
                      setWho(t.renterId);
                      setName(t.name);
                    }}
                  >
                    {t.name}
                  </Chip>
                ))}
                <Chip
                  on={who === "agent"}
                  onClick={() => {
                    setWho("agent");
                    setName("");
                  }}
                >
                  Me (agent)
                </Chip>
              </div>
            )}
            <Input aria-label="Full name" className="min-h-11 text-base" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {who === "agent" ? "I carried out this inspection and the report is accurate." : "I've walked round with the agent and agree this report is accurate."}
            </p>
            <SignaturePad onChange={setSig} />
            <div className="flex gap-2">
              <button type="button" className="min-h-11 rounded-lg border px-3 text-sm" onClick={() => setSigning(false)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={!sig || name.trim().length < 2 || busy !== null || !sync.online}
                className="min-h-11 flex-1 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                onClick={async () => {
                  const ok = await run("sign", {
                    action: "sign_device",
                    role: who === "agent" ? "agent" : "tenant",
                    name: name.trim(),
                    ...(who !== "agent" && who !== "other" ? { renter_id: who } : {}),
                    signature: sig,
                  });
                  if (ok) {
                    setSigning(false);
                    setSig(null);
                  }
                }}
              >
                {busy === "sign" ? "Saving…" : sync.online ? "Save signature" : "Needs signal to save"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setSigning(true)} className="min-h-11 rounded-lg border px-3 text-sm font-semibold">
              Sign on this phone
            </button>
            {hasTenancy && (
              <button
                type="button"
                disabled={busy !== null || !sync.online}
                onClick={() =>
                  run("send", { action: "send_review" }, (d) =>
                    d.emailed
                      ? `Sent to ${d.emailed} tenant${d.emailed === 1 ? "" : "s"}. They have 7 days to comment in their portal.`
                      : `Shared in the tenant portal, but no email went out${d.errors?.length ? ` (${d.errors[0]})` : ""}.`
                  )
                }
                className="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {busy === "send" ? "Sending…" : signoff.review ? "Send again" : "Send to tenants to check"}
              </button>
            )}
          </div>
        )}
        {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
      </section>

      {signoff.comments.length > 0 && (
        <section className="rounded-xl border">
          <p className="border-b px-3 py-2.5 font-semibold">Tenant comments ({signoff.comments.length})</p>
          <ul className="divide-y">
            {signoff.comments.map((c) => (
              <li key={c.id} className="space-y-2 px-3 py-2.5 text-sm">
                <p className="text-xs text-muted-foreground">
                  {c.name} · {new Date(c.createdAt).toLocaleDateString("en-GB")}
                  {c.room ? ` · ${c.room}${c.element ? `: ${c.element}` : ""}` : ""}
                </p>
                <p>{c.text}</p>
                {c.photoUrls.length > 0 && (
                  <div className="flex gap-1.5">
                    {c.photoUrls.map((u) => (
                      <a key={u} href={u} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="Tenant photo" className="h-14 w-14 rounded border object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                {c.decision ? (
                  <p className={`text-xs font-semibold ${c.decision === "accepted" ? "text-green-800" : "text-red-700"}`}>
                    {c.decision === "accepted" ? "Accepted into the report" : "Not accepted"}
                    {c.reply ? `: ${c.reply}` : ""}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <Input
                      aria-label="Reply to tenant"
                      className="min-h-10"
                      placeholder="Reply (optional)"
                      value={replies[c.id] ?? ""}
                      onChange={(e) => setReplies({ ...replies, [c.id]: e.target.value })}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => run(`d:${c.id}`, { action: "decide", comment_id: c.id, decision: "accepted", reply: replies[c.id] })}
                        className="min-h-10 flex-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => run(`d:${c.id}`, { action: "decide", comment_id: c.id, decision: "rejected", reply: replies[c.id] })}
                        className="min-h-10 flex-1 rounded-lg border px-3 text-xs font-semibold"
                      >
                        Don&apos;t accept
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isCheckOut && hasTenancy && tenantItems.length > 0 && (
        <section className="rounded-xl border">
          <div className="border-b px-3 py-2.5">
            <p className="font-semibold">Deposit deductions</p>
            <p className="text-xs text-muted-foreground">Items flagged as the tenant&apos;s. Add a cost, then send them to the tenancy&apos;s deposit return.</p>
          </div>
          <ul className="divide-y">
            {tenantItems.map(({ room, element, roomName, el, flag }) => (
              <li key={`${room}:${element}`} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate font-medium">
                    {roomName}: {el.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{flag.type === "cleaning" ? "Cleaning" : "Damage"}{el.notes ? ` · ${el.notes}` : ""}</span>
                </span>
                <span className="text-sm text-muted-foreground">£</span>
                <Input
                  aria-label={`Cost for ${el.name}`}
                  className="h-11 w-24 text-right text-base tabular-nums"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={costText[`${room}:${element}`] ?? (flag.cost != null ? String(flag.cost) : "")}
                  onChange={(e) => {
                    const v = e.target.value.replace(/[^\d.]/g, "");
                    setCostText((t) => ({ ...t, [`${room}:${element}`]: v }));
                    const cost = v === "" ? undefined : Math.min(100000, Math.round(Number(v) * 100) / 100);
                    if (v !== "" && !Number.isFinite(cost)) return;
                    sync.edit((r) => ({
                      ...r,
                      rooms: r.rooms.map((rm, ri) =>
                        ri !== room
                          ? rm
                          : { ...rm, elements: rm.elements.map((x, ei) => (ei === element && x.flag ? { ...x, flag: { ...x.flag, cost } } : x)) }
                      ),
                    }));
                  }}
                />
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3 border-t px-3 py-2.5">
            <span className="flex-1 text-sm">
              Total <span className="font-semibold tabular-nums">£{depositTotal.toFixed(2)}</span>
              {signoff.depositSentAt && (
                <span className="block text-xs text-muted-foreground">Last sent {new Date(signoff.depositSentAt).toLocaleDateString("en-GB")}</span>
              )}
            </span>
            <button
              type="button"
              disabled={busy !== null || !depositTotal || !sync.online}
              onClick={async () => {
                if (!(await sync.save())) {
                  setMsg("Couldn't save first. Check your signal.");
                  return;
                }
                await run("deposit", { action: "deposit" }, () => "Sent to the deposit return on the tenancy. Check and agree it there.");
              }}
              className="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy === "deposit" ? "Sending…" : "Send to deposit return"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
