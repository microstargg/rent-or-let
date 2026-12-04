"use client";

import { useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ALARM_LABELS,
  CLEANLINESS_LABELS,
  CONDITION_LABELS,
  type InspectionReport,
} from "@/lib/inspections/report";
import { signoffLabel, signoffStatus, type InspectionSignoff } from "@/lib/inspections/signoff";
import { compressPhoto } from "@/lib/inspections/offline-store";

type Target = { room?: string; element?: string } | null;

function Photos({ urls, notes }: { urls: string[]; notes: Record<string, { caption?: string; markedUrl?: string }> }) {
  if (!urls.length) return null;
  return (
    <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
      {urls.map((u) => {
        const src = notes[u]?.markedUrl ?? u;
        return (
          <a key={u} href={src} target="_blank" rel="noreferrer" className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={notes[u]?.caption || "Photo"} loading="lazy" className="h-20 w-20 rounded-lg border object-cover" />
          </a>
        );
      })}
    </div>
  );
}

/**
 * The tenant's view of a shared report: every room and item with photos, a
 * comment button on each (with photos of their own), and "Agree and sign".
 */
export function TenantReportReview({
  inspectionId,
  report,
  summary,
  signoff: initial,
  renterId,
  defaultName,
}: {
  inspectionId: string;
  report: InspectionReport;
  summary: string | null;
  signoff: InspectionSignoff;
  renterId: string;
  defaultName: string;
}) {
  const [signoff, setSignoff] = useState(initial);
  const [target, setTarget] = useState<Target>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState(defaultName);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const status = signoffStatus(signoff);
  const mySig = signoff.signatures.find((s) => s.role === "tenant" && s.renterId === renterId);
  const open = status.kind === "awaiting" || status.kind === "not_sent";

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/portal/inspections/${inspectionId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "That didn't send. Try again.");
      if (data.signoff) setSignoff({ ...data.signoff, comments: data.signoff.comments.filter((c: { renterId: string }) => c.renterId === renterId) });
      return true;
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "That didn't send.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addPhoto(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const blob = await compressPhoto(file);
      const form = new FormData();
      form.set("file", blob, "photo.jpg");
      const res = await fetch(`/api/portal/inspections/${inspectionId}`, { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error ?? "Photo didn't upload");
      setPhotos((p) => [...p, data.url].slice(0, 6));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Photo didn't upload");
    } finally {
      setUploading(false);
    }
  }

  function commentForm() {
    return (
      <div className="mt-2 space-y-2 rounded-lg border bg-muted/30 p-3">
        <Textarea
          aria-label="Your comment"
          rows={3}
          className="text-base"
          placeholder="What's different? e.g. The scratch on the worktop was already there."
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {photos.length > 0 && (
          <div className="flex gap-2">
            {photos.map((u) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt="Your photo" className="h-14 w-14 rounded border object-cover" />
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border bg-background px-3 text-sm font-medium">
            {uploading ? "Uploading…" : "Add a photo"}
            <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => { void addPhoto(e.target.files); e.target.value = ""; }} />
          </label>
          <button type="button" className="min-h-11 rounded-lg border bg-background px-3 text-sm" onClick={() => { setTarget(null); setText(""); setPhotos([]); }}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || uploading || text.trim().length < 2}
            className="min-h-11 flex-1 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            onClick={async () => {
              const ok = await send({ action: "comment", room: target?.room, element: target?.element, text: text.trim(), photo_urls: photos });
              if (ok) {
                setTarget(null);
                setText("");
                setPhotos([]);
                setMsg("Comment sent to your agent.");
              }
            }}
          >
            Send comment
          </button>
        </div>
      </div>
    );
  }

  const isTarget = (room?: string, element?: string) => target !== null && target.room === room && target.element === element;
  const commentButton = (room?: string, element?: string) =>
    open && !isTarget(room, element) ? (
      <button
        type="button"
        onClick={() => {
          setTarget({ room, element });
          setText("");
          setPhotos([]);
        }}
        className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary"
      >
        <MessageSquarePlus className="h-4 w-4" /> Comment
      </button>
    ) : null;

  return (
    <div className="mt-4 space-y-4 pb-10">
      <section className={`rounded-xl border p-4 ${status.kind === "awaiting" ? "border-amber-300 bg-amber-50" : ""}`}>
        <p className={`font-semibold ${status.kind === "awaiting" ? "text-amber-900" : "text-green-800"}`}>
          {status.kind === "awaiting"
            ? `Please check this report by ${status.deadline.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`
            : signoffLabel(status)}
        </p>
        {status.kind === "awaiting" && (
          <p className="mt-1 text-sm text-amber-900">
            Read each room. If something isn&apos;t right, tap Comment and add a photo. If we don&apos;t hear from you by then, the report counts as accepted.
          </p>
        )}
        <a href={`/api/inspections/${inspectionId}/pdf`} className="mt-2 inline-block text-sm font-medium text-primary underline">
          Download the PDF
        </a>
      </section>

      {summary && <p className="text-sm">{summary}</p>}

      {report.rooms.map((room) => (
        <section key={room.name} className="rounded-xl border">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="font-semibold">{room.name}</h2>
            {commentButton(room.name)}
          </div>
          {(room.notes || room.photoUrls.length > 0) && (
            <div className="border-b px-4 py-2.5">
              {room.notes && <p className="text-sm">{room.notes}</p>}
              <Photos urls={room.photoUrls} notes={room.photoNotes} />
            </div>
          )}
          {isTarget(room.name, undefined) && <div className="px-4 pb-3">{commentForm()}</div>}
          <ul className="divide-y">
            {room.elements.map((el) => (
              <li key={el.name} className="px-4 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{el.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {el.checked ? CONDITION_LABELS[el.condition] : "Not checked"}
                      {el.cleanliness ? ` · ${CLEANLINESS_LABELS[el.cleanliness]}` : ""}
                      {el.notes ? ` · ${el.notes}` : ""}
                    </p>
                  </div>
                  {commentButton(room.name, el.name)}
                </div>
                <Photos urls={el.photoUrls} notes={el.photoNotes} />
                {isTarget(room.name, el.name) && commentForm()}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {(report.meters.some((m) => m.reading) || report.keys.length > 0 || report.alarms.length > 0) && (
        <section className="space-y-1 rounded-xl border p-4 text-sm">
          <h2 className="mb-1 font-semibold">Meters, keys and alarms</h2>
          {report.meters.filter((m) => m.reading).map((m) => (
            <p key={m.type} className="capitalize">
              {m.type}: <span className="tabular-nums">{m.reading}</span>
            </p>
          ))}
          {report.keys.map((k, i) => (
            <p key={`k${i}`}>
              {k.name || "Key"}: {k.count}
            </p>
          ))}
          {report.alarms.map((a, i) => (
            <p key={`a${i}`}>
              {ALARM_LABELS[a.type]}
              {a.location ? `, ${a.location}` : ""}: {a.result === "working" ? "tested, working" : a.result === "not_working" ? "not working" : "not tested"}
            </p>
          ))}
        </section>
      )}

      {open && (
        <section className="rounded-xl border p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Anything else?</h2>
            {commentButton(undefined, undefined)}
          </div>
          {isTarget(undefined, undefined) && commentForm()}
        </section>
      )}

      {signoff.comments.length > 0 && (
        <section className="rounded-xl border">
          <h2 className="border-b px-4 py-2.5 font-semibold">Your comments</h2>
          <ul className="divide-y">
            {signoff.comments.map((c) => (
              <li key={c.id} className="px-4 py-2.5 text-sm">
                <p className="text-xs text-muted-foreground">
                  {c.room ? `${c.room}${c.element ? `: ${c.element}` : ""} · ` : ""}
                  {new Date(c.createdAt).toLocaleDateString("en-GB")}
                </p>
                <p>{c.text}</p>
                <p className={`mt-1 text-xs font-semibold ${c.decision === "accepted" ? "text-green-800" : c.decision === "rejected" ? "text-red-700" : "text-muted-foreground"}`}>
                  {c.decision === "accepted" ? "Agreed and added to the report" : c.decision === "rejected" ? "Not agreed" : "Waiting for your agent"}
                  {c.reply ? `: ${c.reply}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {mySig ? (
        <p className="rounded-xl border border-green-300 bg-green-50 p-4 text-sm font-medium text-green-800">
          You signed this report on {new Date(mySig.signedAt).toLocaleDateString("en-GB")}.
        </p>
      ) : (
        open && (
          <section className="space-y-3 rounded-xl border p-4">
            <h2 className="font-semibold">Agree and sign</h2>
            <p className="text-sm text-muted-foreground">Sign once you&apos;re happy, including any comments you&apos;ve sent.</p>
            <div>
              <label htmlFor="sign-name" className="text-sm font-medium">
                Your full name
              </label>
              <Input id="sign-name" className="mt-1 min-h-11 text-base" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I&apos;ve read this report and agree it records the condition of the property, apart from any comments I&apos;ve sent.</span>
            </label>
            <button
              type="button"
              disabled={!agree || name.trim().length < 2 || busy}
              onClick={() => send({ action: "sign", name: name.trim(), agree: true })}
              className="min-h-12 w-full rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Signing…" : "Sign the report"}
            </button>
          </section>
        )
      )}
      {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
    </div>
  );
}
