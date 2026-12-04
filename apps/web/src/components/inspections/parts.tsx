"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Mic, MicOff, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { InspectionSync, PhotoTarget } from "./use-inspection-sync";
import type { PhotoNote } from "@/lib/inspections/report";

export function Chip({
  on,
  tone = "primary",
  onClick,
  children,
  className,
}: {
  on?: boolean;
  tone?: "primary" | "danger" | "warn";
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const onClass =
    tone === "danger"
      ? "border-red-700 bg-red-700 text-white"
      : tone === "warn"
        ? "border-amber-700 bg-amber-700 text-white"
        : "border-primary bg-primary text-primary-foreground";
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "min-h-10 rounded-lg border px-3 text-sm font-medium transition-colors",
        on ? onClass : "border-input bg-background text-foreground hover:bg-muted",
        className
      )}
    >
      {children}
    </button>
  );
}

/** Bar fixed to the bottom of the screen, clear of the sidebar on desktop. */
export function BottomBar({ children, status }: { children: React.ReactNode; status?: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur print:hidden md:left-64">
      <div className="mx-auto max-w-2xl px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {status}
        <div className="mt-1.5 flex gap-2">{children}</div>
      </div>
    </div>
  );
}

export function ProgressRing({ done, total, complete }: { done: number; total: number; complete?: boolean }) {
  if (complete) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-bold text-green-800" aria-label="Done">
        ✓
      </span>
    );
  }
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <span
      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-primary"
      style={{ background: `conic-gradient(var(--primary) ${pct}%, var(--muted) 0)` }}
      aria-label={`${done} of ${total} checked`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-background">
        {total ? `${done}/${total}` : "–"}
      </span>
    </span>
  );
}

/** One line saying where the work is: on the phone, uploading, or saved. */
export function SyncLine({ sync }: { sync: InspectionSync }) {
  const uploading = sync.queue.filter((q) => q.status !== "failed").length;
  let text: string;
  let tone = "text-green-800";
  if (!sync.online) {
    text = `Offline. Saved on this phone${uploading ? `, ${uploading} photo${uploading === 1 ? "" : "s"} waiting` : ""}. Uploads when signal returns.`;
    tone = "text-amber-800";
  } else if (sync.failedCount) {
    text = `${sync.failedCount} photo${sync.failedCount === 1 ? "" : "s"} failed to upload. Open the item to retry.`;
    tone = "text-red-700";
  } else if (uploading) {
    text = `Uploading ${uploading} photo${uploading === 1 ? "" : "s"}…`;
    tone = "text-primary";
  } else if (sync.saveState === "error") {
    text = "Not saved yet. Kept on this phone and will retry.";
    tone = "text-amber-800";
  } else if (sync.saveState === "saving" || sync.dirty) {
    text = "Saving…";
    tone = "text-muted-foreground";
  } else {
    text = "All changes saved";
  }
  return (
    <p className={cn("flex items-center gap-1.5 text-xs font-medium", tone)} role="status">
      <span
        className={cn(
          "h-2 w-2 shrink-0 rounded-full",
          !sync.online || sync.saveState === "error" ? "bg-amber-600" : sync.failedCount ? "bg-red-700" : "bg-green-600"
        )}
      />
      {text}
    </p>
  );
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

function speechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => SpeechRecognitionLike) | null;
}

/**
 * Free dictation with the browser's own speech engine. Hidden where the browser
 * has none (the keyboard's mic button still works everywhere).
 */
export function MicButton({ onText }: { onText: (text: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => setSupported(Boolean(speechCtor())), []);
  useEffect(() => () => rec.current?.stop(), []);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = speechCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "en-GB";
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      const parts: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i]!;
        if (res.isFinal && res[0]) parts.push(res[0].transcript);
      }
      const text = parts.join(" ").trim();
      if (text) onText(text.charAt(0).toUpperCase() + text.slice(1));
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={listening ? "Stop dictation" : "Dictate a note"}
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border",
        listening ? "border-red-700 bg-red-700 text-white" : "bg-muted text-primary"
      )}
    >
      {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
    </button>
  );
}

/** Thumbnails for a target: uploaded photos plus any still waiting on the phone. */
export function PhotoStrip({
  sync,
  target,
  urls,
  notes,
  onOpen,
  size = "md",
}: {
  sync: InspectionSync;
  target: PhotoTarget;
  urls: string[];
  notes?: Record<string, PhotoNote>;
  onOpen?: (url: string) => void;
  size?: "sm" | "md";
}) {
  const pending = sync.pendingFor(target);
  if (!urls.length && !pending.length) return null;
  const box = size === "sm" ? "h-14 w-14" : "h-20 w-20";
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {urls.map((url) => (
        <button
          key={url}
          type="button"
          onClick={() => onOpen?.(url)}
          className={cn("relative shrink-0 overflow-hidden rounded-lg border", box)}
          aria-label={notes?.[url]?.caption ? `Photo: ${notes[url]!.caption}` : "Open photo"}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={notes?.[url]?.markedUrl ?? url} alt="" loading="lazy" className="h-full w-full object-cover" />
          {notes?.[url]?.markedUrl && (
            <span className="absolute right-0.5 top-0.5 rounded bg-red-700 px-1 text-[9px] font-bold text-white">MARKED</span>
          )}
          {notes?.[url]?.caption && (
            <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 text-[10px] text-white">{notes[url]!.caption}</span>
          )}
        </button>
      ))}
      {pending.map((item) => (
        <div key={item.id} className={cn("relative shrink-0", box)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.preview}
            alt=""
            className={cn("h-full w-full rounded-lg border object-cover", item.status === "failed" ? "opacity-40" : "opacity-70")}
          />
          <span className="absolute inset-x-0 bottom-0 rounded-b-lg bg-black/60 px-1 text-center text-[10px] text-white">
            {item.status === "failed" ? "Failed" : item.status === "uploading" ? "Uploading" : "Waiting"}
          </span>
          {item.status === "failed" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
              <button type="button" className="rounded bg-background px-1.5 text-[11px] font-semibold text-primary" onClick={() => sync.retry(item.id)}>
                Retry
              </button>
              <button type="button" className="rounded bg-background px-1.5 text-[11px] text-red-700" onClick={() => sync.discard(item.id)}>
                Drop
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Camera and library buttons. The camera opens the in-app rapid-fire camera. */
export function PhotoButtons({
  onCamera,
  onFiles,
  single,
  cameraLabel = "Camera",
}: {
  onCamera: () => void;
  onFiles: (files: FileList | null) => void;
  single?: boolean;
  cameraLabel?: string;
}) {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={onCamera}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"
      >
        <Camera className="h-4 w-4" /> {cameraLabel}
      </button>
      <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
        <ImagePlus className="h-4 w-4" /> Library
        <input
          type="file"
          accept="image/*"
          multiple={!single}
          className="sr-only"
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}

export function SheetHeader({ title, sub, onClose }: { title: React.ReactNode; sub?: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-semibold">{title}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-muted">
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

/** Adds a phrase to existing notes without doubling it up. */
export function appendNote(current: string, phrase: string): string {
  const trimmed = current.trim();
  if (!trimmed) return phrase;
  if (trimmed.toLowerCase().includes(phrase.toLowerCase())) return current;
  return `${trimmed.replace(/[.,;]$/, "")}. ${phrase}`;
}
