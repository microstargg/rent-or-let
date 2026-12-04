"use client";

import { useCallback, useEffect, useState } from "react";
import { parseBaselineReport, parseInspectionReport } from "@/lib/inspections/report";
import { useInspectionSync, type PhotoTarget } from "./use-inspection-sync";
import { CameraOverlay } from "./camera";
import { ItemSheet } from "./item-sheet";
import { PhotoViewer } from "./photo-viewer";
import { MetersView, RoomList, RoomView } from "./views";
import { FinishView } from "./finish-view";
import { IssuesPanel } from "./issues-panel";
import { KeysAndAlarms } from "./keys-alarms";
import { SignoffPanel, type SignoffTenant } from "./signoff-panel";
import type { InspectionSignoff } from "@/lib/inspections/signoff";

type Screen = { view: "rooms" } | { view: "room"; room: number } | { view: "meters" } | { view: "finish" };
type Overlay =
  | null
  | { kind: "item"; room: number; element: number }
  | { kind: "camera"; target: PhotoTarget; title: string; single?: boolean }
  | { kind: "photo"; target: PhotoTarget; url: string };

interface Nav {
  screen: Screen;
  overlay: Overlay;
}

const HISTORY_KEY = "inspectionNav";

/**
 * Phone-first inspection: a list of rooms, one room at a time, a bottom sheet
 * per item and a camera that stays open. Each screen and sheet is a history
 * entry, so the phone's back gesture steps back through them.
 */
export function InspectionApp({
  inspectionId,
  initialMeta,
  initialNotes,
  initialSummary,
  completed,
  renderedAt,
  phrases,
  comparison,
  type,
  signoff,
  tenants,
  hasTenancy,
}: {
  inspectionId: string;
  initialMeta: unknown;
  initialNotes?: string | null;
  initialSummary?: string | null;
  completed: boolean;
  renderedAt: number;
  phrases: string[];
  comparison?: React.ReactNode;
  type: string;
  signoff: InspectionSignoff;
  tenants: SignoffTenant[];
  hasTenancy: boolean;
}) {
  const sync = useInspectionSync({
    inspectionId,
    renderedAt,
    initial: {
      report: parseInspectionReport(initialMeta),
      notes: initialNotes ?? "",
      summary: initialSummary ?? "",
    },
  });
  const [baseline] = useState(() => parseBaselineReport(initialMeta));
  const [nav, setNav] = useState<Nav>({ screen: { view: "rooms" }, overlay: null });

  useEffect(() => {
    const state = window.history.state as Record<string, unknown> | null;
    const saved = state?.[HISTORY_KEY] as Nav | undefined;
    if (saved) setNav(saved);
    else window.history.replaceState({ ...(state ?? {}), [HISTORY_KEY]: nav }, "");
    const onPop = (e: PopStateEvent) => {
      const next = (e.state as Record<string, unknown> | null)?.[HISTORY_KEY] as Nav | undefined;
      setNav(next ?? { screen: { view: "rooms" }, overlay: null });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const push = useCallback((next: Nav) => {
    const state = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.pushState({ ...state, [HISTORY_KEY]: next }, "");
    setNav(next);
    if (!next.overlay) window.scrollTo({ top: 0 });
  }, []);

  const replace = useCallback((next: Nav) => {
    const state = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.replaceState({ ...state, [HISTORY_KEY]: next }, "");
    setNav(next);
  }, []);

  const back = useCallback(() => window.history.back(), []);

  // Stop the page behind a sheet or the camera from scrolling.
  const hasOverlay = Boolean(nav.overlay);
  useEffect(() => {
    if (!hasOverlay) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [hasOverlay]);

  const go = (screen: Screen) => push({ screen, overlay: null });
  const overlay = (o: Overlay) => push({ screen: nav.screen, overlay: o });
  const openCamera = (target: PhotoTarget, title: string, single?: boolean) => overlay({ kind: "camera", target, title, single });
  const openPhoto = (target: PhotoTarget, url: string) => overlay({ kind: "photo", target, url });

  const { report } = sync;
  const screen = nav.screen;
  const roomIndex = screen.view === "room" ? screen.room : -1;
  const room = roomIndex >= 0 ? report.rooms[roomIndex] : undefined;
  const baselineRoom = room ? baseline?.rooms.find((r) => r.name === room.name) : undefined;

  function nextRoom() {
    const after = report.rooms.findIndex((r, i) => i > roomIndex && !r.done);
    const target = after >= 0 ? after : roomIndex + 1 < report.rooms.length ? roomIndex + 1 : -1;
    // Replace so "back" from the next room returns to the list, not the previous room.
    replace({ screen: target >= 0 ? { view: "room", room: target } : { view: "meters" }, overlay: null });
    window.scrollTo({ top: 0 });
  }

  const o = nav.overlay;

  return (
    <div className="mx-auto max-w-2xl">
      {screen.view === "rooms" && (
        <RoomList
          sync={sync}
          completed={completed}
          comparison={comparison}
          onOpenRoom={(i) => go({ view: "room", room: i })}
          onMeters={() => go({ view: "meters" })}
          onFinish={() => go({ view: "finish" })}
        />
      )}
      {screen.view === "room" && room && (
        <RoomView
          key={roomIndex}
          sync={sync}
          index={roomIndex}
          baseline={baselineRoom}
          onBack={back}
          onNextRoom={nextRoom}
          onOpenItem={(element) => overlay({ kind: "item", room: roomIndex, element })}
          onCamera={openCamera}
          onOpenPhoto={openPhoto}
        />
      )}
      {screen.view === "room" && !room && (
        <p className="text-sm text-muted-foreground">
          That room has been removed.{" "}
          <button type="button" className="text-primary underline" onClick={() => replace({ screen: { view: "rooms" }, overlay: null })}>
            Back to rooms
          </button>
        </p>
      )}
      {screen.view === "meters" && (
        <MetersView
          sync={sync}
          baseline={baseline}
          onBack={back}
          onNext={() => replace({ screen: { view: "finish" }, overlay: null })}
          onCamera={openCamera}
          onOpenPhoto={openPhoto}
        >
          <KeysAndAlarms sync={sync} />
        </MetersView>
      )}
      {screen.view === "finish" && (
        <FinishView
          sync={sync}
          inspectionId={inspectionId}
          completed={completed}
          onBack={back}
          onOpenRoom={(i) => go({ view: "room", room: i })}
        >
          <IssuesPanel sync={sync} inspectionId={inspectionId} onOpenItem={(room, element) => overlay({ kind: "item", room, element })} />
          <SignoffPanel
            sync={sync}
            inspectionId={inspectionId}
            initial={signoff}
            tenants={tenants}
            hasTenancy={hasTenancy}
            isCheckOut={type === "move_out"}
            completed={completed}
          />
        </FinishView>
      )}

      {o?.kind === "item" && report.rooms[o.room]?.elements[o.element] && (
        <ItemSheet
          sync={sync}
          room={o.room}
          element={o.element}
          phrases={phrases}
          baseline={baseline?.rooms
            .find((r) => r.name === report.rooms[o.room]!.name)
            ?.elements.find((e) => e.name === report.rooms[o.room]!.elements[o.element]!.name)}
          position={{
            index: o.element,
            total: report.rooms[o.room]!.elements.length,
            roomName: report.rooms[o.room]!.name,
          }}
          onClose={back}
          onPrev={() => o.element > 0 && replace({ screen, overlay: { ...o, element: o.element - 1 } })}
          onNext={() =>
            o.element < report.rooms[o.room]!.elements.length - 1
              ? replace({ screen, overlay: { ...o, element: o.element + 1 } })
              : back()
          }
          onCamera={openCamera}
          onOpenPhoto={openPhoto}
          onRemove={() => {
            if (!window.confirm("Remove this item and its photos?")) return;
            sync.edit((r) => ({
              ...r,
              rooms: r.rooms.map((rm, ri) => (ri === o.room ? { ...rm, elements: rm.elements.filter((_, ei) => ei !== o.element) } : rm)),
            }));
            back();
          }}
        />
      )}
      {o?.kind === "camera" && (
        <CameraOverlay
          title={o.title}
          single={o.single}
          onClose={back}
          onPhotos={(blobs) => {
            sync.enqueue(o.target, blobs);
            if (o.target.kind === "element") {
              const t = o.target;
              sync.edit((r) => ({
                ...r,
                rooms: r.rooms.map((rm, ri) =>
                  ri !== t.room ? rm : { ...rm, elements: rm.elements.map((el, ei) => (ei === t.element ? { ...el, checked: true } : el)) }
                ),
              }));
            }
          }}
        />
      )}
      {o?.kind === "photo" && <PhotoViewer sync={sync} target={o.target} url={o.url} onClose={back} />}
    </div>
  );
}
