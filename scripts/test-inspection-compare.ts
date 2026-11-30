import assert from "node:assert/strict";
import { compareReports } from "../apps/web/src/lib/inspections/compare";

const el = (name: string, condition: string, notes = "") => ({ name, condition, notes, photoUrls: [] as string[] });
const before = { report: { rooms: [{ name: "Lounge", notes: "", photoUrls: [], done: true, elements: [el("Carpet", "good"), el("Walls", "fair")] }], meters: [{ type: "electricity", reading: "100", photoUrl: "" }] } };
const after = { report: { rooms: [{ name: "lounge", notes: "", photoUrls: [], done: true, elements: [el("Carpet", "poor", "stain"), el("Walls", "good"), el("Blind", "missing")] }], meters: [{ type: "electricity", reading: "250", photoUrl: "" }] } };
const c = compareReports(before, after);
assert.equal(c.worse.length, 1);
assert.equal(c.worse[0].element, "Carpet");
assert.equal(c.worse[0].steps, -2);
assert.equal(c.better.length, 1);
assert.equal(c.added.length, 1);
assert.equal(c.meters.length, 1);
const same = compareReports(before, before);
assert.equal(same.worse.length + same.better.length + same.added.length, 0);
assert.equal(same.unchanged, 2);
console.log("inspection compare: ok");
