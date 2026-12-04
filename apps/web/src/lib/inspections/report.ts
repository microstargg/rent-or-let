import { z } from "zod";

export const INSPECTION_TYPES = ["move_in", "interim", "move_out"] as const;
export type InspectionType = (typeof INSPECTION_TYPES)[number];

/**
 * Condition scale used by most UK inventory clerks. Older reports used
 * "excellent", which reads as "good" now.
 */
export const ELEMENT_CONDITIONS = ["good", "fair", "poor", "damaged", "missing"] as const;
export type ElementCondition = (typeof ELEMENT_CONDITIONS)[number];

export const CLEANLINESS = ["clean", "needs_cleaning"] as const;
export type Cleanliness = (typeof CLEANLINESS)[number];

export const CONDITION_LABELS: Record<ElementCondition, string> = {
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  damaged: "Damaged",
  missing: "Missing",
};

export const CLEANLINESS_LABELS: Record<Cleanliness, string> = {
  clean: "Clean",
  needs_cleaning: "Needs cleaning",
};

const conditionSchema = z.preprocess(
  (v) => (v === "excellent" ? "good" : v),
  z.enum(ELEMENT_CONDITIONS).default("good")
);

/** Caption, capture time and marked-up copy for a photo, keyed by the photo's URL. */
export const photoNoteSchema = z.object({
  caption: z.string().max(200).optional().default(""),
  takenAt: z.string().optional(),
  /** Copy with circles, arrows and labels drawn on. The original is kept as well. */
  markedUrl: z.string().optional(),
});
export type PhotoNote = z.infer<typeof photoNoteSchema>;

const photoNotesSchema = z.record(z.string(), photoNoteSchema).default({});

export const FLAG_TYPES = ["repair", "cleaning", "tenant_damage", "note"] as const;
export type FlagType = (typeof FLAG_TYPES)[number];
export const FLAG_LABELS: Record<FlagType, string> = {
  repair: "Needs repair",
  cleaning: "Needs cleaning",
  tenant_damage: "Tenant damage",
  note: "Note only",
};

export const RESPONSIBLE = ["landlord", "tenant", "agent"] as const;
export type Responsible = (typeof RESPONSIBLE)[number];
export const RESPONSIBLE_LABELS: Record<Responsible, string> = {
  landlord: "Landlord",
  tenant: "Tenant",
  agent: "Agent",
};

/** Something on an item that needs doing, and who it falls to. */
export const itemFlagSchema = z.object({
  type: z.enum(FLAG_TYPES),
  responsible: z.enum(RESPONSIBLE).default("landlord"),
  /** Repair raised from this flag. */
  ticketId: z.string().uuid().optional(),
  /** Proposed deposit deduction in pounds (check-out, tenant's responsibility). */
  cost: z.number().min(0).max(100000).optional(),
});
export type ItemFlag = z.infer<typeof itemFlagSchema>;

export const inspectionElementSchema = z.object({
  name: z.string().min(1),
  condition: conditionSchema,
  /** Null until someone rates it. */
  cleanliness: z.enum(CLEANLINESS).nullable().optional().default(null),
  /** False until the clerk has looked at it. Reports from before this field count as checked. */
  checked: z.boolean().default(true),
  notes: z.string().optional().default(""),
  photoUrls: z.array(z.string()).default([]),
  photoNotes: photoNotesSchema,
  flag: itemFlagSchema.nullable().optional().default(null),
});

export const inspectionRoomSchema = z.object({
  name: z.string().min(1),
  notes: z.string().optional().default(""),
  photoUrls: z.array(z.string()).default([]),
  photoNotes: photoNotesSchema,
  done: z.boolean().default(false),
  elements: z.array(inspectionElementSchema).default([]),
});

export const inspectionMeterSchema = z.object({
  type: z.enum(["electricity", "gas", "water"]),
  reading: z.string().optional().default(""),
  photoUrl: z.string().optional().default(""),
});

export const inspectionKeySchema = z.object({
  name: z.string().max(80),
  count: z.number().int().min(0).max(99).default(1),
  notes: z.string().max(200).optional().default(""),
});

export const ALARM_TYPES = ["smoke", "co"] as const;
export const ALARM_LABELS: Record<(typeof ALARM_TYPES)[number], string> = {
  smoke: "Smoke alarm",
  co: "Carbon monoxide alarm",
};

/** Smoke and CO alarms. Landlords must check they work on the first day of a tenancy. */
export const inspectionAlarmSchema = z.object({
  type: z.enum(ALARM_TYPES),
  location: z.string().max(80).default(""),
  result: z.enum(["working", "not_working"]).nullable().default(null),
  testedAt: z.string().optional(),
});

export const inspectionReportSchema = z.object({
  rooms: z.array(inspectionRoomSchema).default([]),
  meters: z.array(inspectionMeterSchema).default([]),
  keys: z.array(inspectionKeySchema).default([]),
  alarms: z.array(inspectionAlarmSchema).default([]),
});

export type InspectionReport = z.infer<typeof inspectionReportSchema>;
export type InspectionRoom = InspectionReport["rooms"][number];
export type InspectionElement = InspectionRoom["elements"][number];

export type InspectionKey = InspectionReport["keys"][number];
export type InspectionAlarm = InspectionReport["alarms"][number];

export function emptyInspectionReport(): InspectionReport {
  return { rooms: [], meters: [], keys: [], alarms: [] };
}

export function parseInspectionReport(meta: unknown): InspectionReport {
  if (meta && typeof meta === "object" && "report" in meta) {
    const nested = inspectionReportSchema.safeParse((meta as { report: unknown }).report);
    if (nested.success) return nested.data;
  }
  const parsed = inspectionReportSchema.safeParse(meta ?? {});
  if (parsed.success) return parsed.data;
  return emptyInspectionReport();
}

/** Check-in report a move-out is compared against (stored on the move-out's meta). */
export function parseBaselineReport(meta: unknown): InspectionReport | null {
  if (!meta || typeof meta !== "object" || !("baseline" in meta)) return null;
  const parsed = inspectionReportSchema.safeParse((meta as { baseline: unknown }).baseline);
  return parsed.success ? parsed.data : null;
}

/** Same rooms and items as the check-in, with notes, photos and readings cleared for the new visit. */
export function reportFromBaseline(baseline: InspectionReport): InspectionReport {
  return {
    rooms: baseline.rooms.map((room) => ({
      name: room.name,
      notes: "",
      photoUrls: [],
      photoNotes: {},
      done: false,
      elements: room.elements.map((el) => ({
        name: el.name,
        condition: el.condition,
        cleanliness: el.cleanliness ?? null,
        checked: false,
        notes: "",
        photoUrls: [],
        photoNotes: {},
        flag: null,
      })),
    })),
    meters: baseline.meters.map((m) => ({ type: m.type, reading: "", photoUrl: "" })),
    keys: baseline.keys.map((k) => ({ ...k, notes: "" })),
    alarms: baseline.alarms.map((a) => ({ type: a.type, location: a.location, result: null })),
  };
}

const HALL = ["Front door", "Walls", "Ceiling", "Flooring", "Lighting"];
const KITCHEN = ["Units", "Worktops", "Oven / hob", "Fridge freezer", "Sink and taps", "Flooring", "Walls"];
const LIVING = ["Walls", "Ceiling", "Flooring", "Windows", "Radiator", "Lighting and sockets"];
const BEDROOM = ["Door", "Walls", "Ceiling", "Flooring", "Windows", "Radiator", "Lighting and sockets"];
const BATHROOM = ["Bath / shower", "Toilet", "Basin and taps", "Tiling", "Extractor", "Flooring"];

/** Starting rooms for a new check-in, from the property's type, bedrooms and bathrooms. */
export function defaultInspectionReport(
  bedrooms: number,
  opts: { bathrooms?: number | null; propertyType?: string | null } = {}
): InspectionReport {
  const type = opts.propertyType ?? "";
  const rooms: InspectionRoom[] = [
    defaultRoom(type === "flat" ? "Entrance / hall" : "Entrance / hall and stairs", ...HALL),
    defaultRoom("Kitchen", ...KITCHEN),
    defaultRoom("Living room", ...LIVING),
  ];
  const beds = Math.max(1, Math.min(bedrooms || 1, 8));
  for (let i = 1; i <= beds; i++) rooms.push(defaultRoom(`Bedroom ${i}`, ...BEDROOM));
  const baths = Math.max(1, Math.min(opts.bathrooms || 1, 4));
  for (let i = 1; i <= baths; i++) rooms.push(defaultRoom(baths > 1 ? `Bathroom ${i}` : "Bathroom", ...BATHROOM));
  if (type === "flat") {
    rooms.push(defaultRoom("Communal areas", "Entrance", "Stairs / lift", "Bin store"));
  } else if (type !== "commercial") {
    rooms.push(defaultRoom("Front and back garden", "Paths", "Fences and gates", "Lawn and borders", "Bins"));
    rooms.push(defaultRoom("Exterior", "Doors", "Windows", "Guttering"));
  }
  return {
    rooms,
    meters: [
      { type: "electricity", reading: "", photoUrl: "" },
      { type: "gas", reading: "", photoUrl: "" },
      { type: "water", reading: "", photoUrl: "" },
    ],
    keys: [
      { name: "Front door", count: 2, notes: "" },
      { name: "Back door", count: 1, notes: "" },
    ],
    alarms: [
      { type: "smoke", location: "Hall", result: null },
      ...(type === "flat" ? [] : [{ type: "smoke" as const, location: "Landing", result: null }]),
      { type: "co", location: "Boiler / kitchen", result: null },
    ],
  };
}

export function defaultRoom(name: string, ...elements: string[]): InspectionRoom {
  return { name, notes: "", photoUrls: [], photoNotes: {}, done: false, elements: elements.map(newElement) };
}

export function newElement(name: string): InspectionElement {
  return { name, condition: "good", cleanliness: null, checked: false, notes: "", photoUrls: [], photoNotes: {}, flag: null };
}

/** A copy of the room's items with ratings, notes and photos cleared ("Bedroom 2 like Bedroom 1"). */
export function copyRoom(room: InspectionRoom, name: string): InspectionRoom {
  return { ...defaultRoom(name), elements: room.elements.map((el) => newElement(el.name)) };
}

/** Phrases offered as quick-note chips until the agency sets its own in Settings. */
export const DEFAULT_INSPECTION_PHRASES = [
  "Fair wear and tear",
  "Scuffs",
  "Marks",
  "Light scratches",
  "Chipped",
  "Cracked",
  "Stained",
  "Worn",
  "Loose",
  "Not working",
  "Blown seal",
  "Mould",
  "Damp",
  "Limescale",
  "Dusty",
  "Nail / screw holes",
  "Blu tack marks",
  "Recently decorated",
  "New",
];

export function addMonthsIso(startDate: string, months: number): Date {
  const d = new Date(`${startDate}T10:00:00`);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

/** How many items in the room still need looking at. */
export function uncheckedCount(room: InspectionRoom): number {
  return room.elements.filter((el) => !el.checked).length;
}

/** Fills blank room and item names (mid-edit) so the report always validates. */
export function withNames(report: InspectionReport): InspectionReport {
  return {
    ...report,
    rooms: report.rooms.map((room, i) => ({
      ...room,
      name: room.name.trim() || `Room ${i + 1}`,
      elements: room.elements.map((el, j) => ({ ...el, name: el.name.trim() || `Item ${j + 1}` })),
    })),
  };
}

export interface FlaggedItem {
  room: number;
  element: number;
  roomName: string;
  el: InspectionElement;
  flag: ItemFlag;
}

/** Every item with a flag, in walk-round order. */
export function flaggedItems(report: InspectionReport): FlaggedItem[] {
  return report.rooms.flatMap((r, room) =>
    r.elements.flatMap((el, element) => (el.flag ? [{ room, element, roomName: r.name, el, flag: el.flag }] : []))
  );
}
