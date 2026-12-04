"use client";

import { useEffect, useRef, useState } from "react";
import { Camera as CameraIcon, X } from "lucide-react";

/**
 * Rapid-fire camera that stays open: each tap of the shutter files a photo
 * straight away. Falls back to the phone's own camera app when the browser
 * won't share the camera (permission refused, old phone, desktop without one).
 */
export function CameraOverlay({
  title,
  single,
  onPhotos,
  onClose,
}: {
  title: string;
  /** Close after one shot (meters). */
  single?: boolean;
  onPhotos: (blobs: Blob[]) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"starting" | "live" | "fallback">("starting");
  const [shots, setShots] = useState<string[]>([]);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState("fallback");
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        setState("live");
      } catch {
        if (!cancelled) setState("fallback");
      }
    }
    void start();
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, []);

  const shotsRef = useRef<string[]>([]);
  shotsRef.current = shots;
  useEffect(() => () => shotsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

  function shoot() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        onPhotos([blob]);
        setShots((s) => [URL.createObjectURL(blob), ...s].slice(0, 6));
        setFlash(true);
        setTimeout(() => setFlash(false), 120);
        if (navigator.vibrate) navigator.vibrate(15);
        if (single) onClose();
      },
      "image/jpeg",
      0.9
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-label={`Camera: ${title}`}>
      <div className="flex items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={onClose} aria-label="Close camera" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</p>
        <span className="text-xs text-white/80">{shots.length ? `${shots.length} taken` : ""}</span>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <video ref={video} playsInline muted className="h-full w-full object-cover" />
        {flash && <div className="absolute inset-0 bg-white/60" />}
        {state === "starting" && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/80">Starting camera…</p>}
        {state === "fallback" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            <p className="text-sm text-white/90">
              The camera can&apos;t open inside the app on this phone. Use the phone&apos;s camera instead. Photos still go to this item.
            </p>
            <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black">
              <CameraIcon className="h-5 w-5" /> Take a photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = "";
                  if (!files.length) return;
                  onPhotos(files);
                  setShots((s) => [...files.map((f) => URL.createObjectURL(f)), ...s].slice(0, 6));
                  if (single) onClose();
                }}
              />
            </label>
          </div>
        )}
        <p className="absolute inset-x-0 top-2 text-center text-[11px] text-white/80">Keep people, post and ID out of shot</p>
      </div>

      <div className="flex items-center justify-between px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex w-24 gap-1">
          {shots.slice(0, 3).map((u) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={u} alt="" className="h-9 w-9 rounded-md border border-white/40 object-cover" />
          ))}
        </div>
        <button
          type="button"
          onClick={shoot}
          disabled={state !== "live"}
          aria-label="Take photo"
          className="h-[72px] w-[72px] rounded-full border-4 border-white bg-white/20 active:bg-white/60 disabled:opacity-40"
        />
        <button type="button" onClick={onClose} className="w-24 text-right text-base font-semibold">
          Done
        </button>
      </div>
    </div>
  );
}
