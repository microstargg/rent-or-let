"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Circle, PenLine, Type, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Tool = "circle" | "arrow" | "pen" | "text";
type Pt = { x: number; y: number };
type Shape =
  | { tool: "circle" | "arrow"; color: string; a: Pt; b: Pt }
  | { tool: "pen"; color: string; pts: Pt[] }
  | { tool: "text"; color: string; at: Pt; text: string };

const COLORS = ["#e11d1d", "#facc15", "#ffffff"];
const MAX_EDGE = 1600;

/**
 * Draw circles, arrows, lines and labels on a photo. Saves a new JPEG; the
 * original photo is left as it was.
 */
export function MarkupEditor({ src, onSave, onClose }: { src: string; onSave: (blob: Blob) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState<"loading" | "ok" | "error">("loading");
  const [tool, setTool] = useState<Tool>("circle");
  const [color, setColor] = useState(COLORS[0]!);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const drawing = useRef<Shape | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      img.current = image;
      const c = canvas.current;
      if (!c) return;
      const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
      c.width = Math.round(image.naturalWidth * scale);
      c.height = Math.round(image.naturalHeight * scale);
      setReady("ok");
    };
    image.onerror = () => setReady("error");
    image.src = src;
  }, [src]);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !img.current || ready !== "ok") return;
    ctx.drawImage(img.current, 0, 0, c.width, c.height);
    const lw = Math.max(4, Math.round(c.width / 180));
    const all = drawing.current ? [...shapes, drawing.current] : shapes;
    for (const s of all) {
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = lw;
      if (s.tool === "circle" && "a" in s) {
        const cx = (s.a.x + s.b.x) / 2;
        const cy = (s.a.y + s.b.y) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(4, Math.abs(s.b.x - s.a.x) / 2), Math.max(4, Math.abs(s.b.y - s.a.y) / 2), 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.tool === "arrow" && "a" in s) {
        const ang = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
        const head = lw * 4;
        ctx.beginPath();
        ctx.moveTo(s.a.x, s.a.y);
        ctx.lineTo(s.b.x, s.b.y);
        ctx.moveTo(s.b.x, s.b.y);
        ctx.lineTo(s.b.x - head * Math.cos(ang - 0.5), s.b.y - head * Math.sin(ang - 0.5));
        ctx.moveTo(s.b.x, s.b.y);
        ctx.lineTo(s.b.x - head * Math.cos(ang + 0.5), s.b.y - head * Math.sin(ang + 0.5));
        ctx.stroke();
      } else if (s.tool === "pen") {
        ctx.beginPath();
        s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      } else if (s.tool === "text") {
        const size = Math.max(22, Math.round(c.width / 28));
        ctx.font = `700 ${size}px system-ui, sans-serif`;
        const w = ctx.measureText(s.text).width;
        ctx.shadowBlur = 0;
        ctx.fillStyle = s.color === "#ffffff" ? "#101418" : s.color;
        ctx.fillRect(s.at.x - size * 0.3, s.at.y - size * 1.05, w + size * 0.6, size * 1.4);
        ctx.fillStyle = s.color === "#facc15" ? "#101418" : "#ffffff";
        ctx.fillText(s.text, s.at.x, s.at.y);
      }
    }
  });

  function point(e: React.PointerEvent<HTMLCanvasElement>): Pt {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (ready !== "ok") return;
    const p = point(e);
    if (tool === "text") {
      const text = window.prompt("Label")?.trim();
      if (text) setShapes((s) => [...s, { tool: "text", color, at: p, text: text.slice(0, 40) }]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = tool === "pen" ? { tool, color, pts: [p] } : { tool, color, a: p, b: p };
    force((n) => n + 1);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = drawing.current;
    if (!d) return;
    const p = point(e);
    if (d.tool === "pen") d.pts.push(p);
    else if (d.tool !== "text") d.b = p;
    force((n) => n + 1);
  }

  function up() {
    const d = drawing.current;
    drawing.current = null;
    if (!d) return;
    const tiny = d.tool !== "pen" && d.tool !== "text" && Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) < 8;
    if (!tiny) setShapes((s) => [...s, d]);
    else force((n) => n + 1);
  }

  function save() {
    canvas.current?.toBlob((b) => b && onSave(b), "image/jpeg", 0.85);
  }

  const tools: { id: Tool; label: string; icon: React.ReactNode }[] = [
    { id: "circle", label: "Circle", icon: <Circle className="h-5 w-5" /> },
    { id: "arrow", label: "Arrow", icon: <ArrowUpRight className="h-5 w-5" /> },
    { id: "pen", label: "Draw", icon: <PenLine className="h-5 w-5" /> },
    { id: "text", label: "Label", icon: <Type className="h-5 w-5" /> },
  ];

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white" role="dialog" aria-label="Mark up photo">
      <div className="flex items-center justify-between gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={onClose} aria-label="Cancel" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <p className="text-sm font-semibold">Mark up</p>
        <button
          type="button"
          onClick={save}
          disabled={!shapes.length}
          className="min-h-11 rounded-full bg-white px-4 text-sm font-semibold text-black disabled:opacity-40"
        >
          Save copy
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2">
        {ready === "loading" && <p className="text-sm text-white/80">Loading photo…</p>}
        {ready === "error" && <p className="text-sm text-white/80">This photo can&apos;t be marked up offline. Try again with signal.</p>}
        <canvas
          ref={canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className={cn("max-h-full max-w-full touch-none", ready !== "ok" && "hidden")}
        />
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex gap-1.5">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-label={t.label}
              aria-pressed={tool === t.id}
              onClick={() => setTool(t.id)}
              className={cn("flex h-11 w-11 items-center justify-center rounded-xl", tool === t.id ? "bg-red-600" : "bg-white/10")}
            >
              {t.icon}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${c}`}
              onClick={() => setColor(c)}
              className={cn("h-8 w-8 rounded-full border-2", color === c ? "border-white" : "border-white/20")}
              style={{ background: c }}
            />
          ))}
          <button
            type="button"
            aria-label="Undo"
            onClick={() => setShapes((s) => s.slice(0, -1))}
            disabled={!shapes.length}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 disabled:opacity-40"
          >
            <Undo2 className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
