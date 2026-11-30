/** npx tsx --conditions=react-server scripts/test-applicant-match.ts */
import assert from "node:assert/strict";
import { criteriaFromProperty, outwardCode, parseCriteria, propertyMatches } from "../apps/web/src/lib/lettings/applicant-match";

const home = (o: Partial<{ id: string; bedrooms: number; pricePcm: string; postcode: string; town: string; street: string }> = {}) => ({
  id: "p1", bedrooms: 2, pricePcm: "650.00", postcode: "TS1 4AB", town: "Middlesbrough", street: "Howe Street", ...o,
});
assert.equal(outwardCode("ts10 1aa"), "TS10");
assert.equal(outwardCode("TS1 4AB"), "TS1");
assert.ok(propertyMatches(home(), { areas: ["TS1"] }));
assert.ok(!propertyMatches(home({ postcode: "TS10 1AA" }), { areas: ["TS1"] }));
assert.ok(propertyMatches(home(), { areas: ["TS1 4"] }));
assert.ok(!propertyMatches(home(), { areas: ["TS1 5"] }));
assert.ok(propertyMatches(home(), { areas: ["TS"] }));
assert.ok(propertyMatches(home(), { areas: ["howe street"] }));
assert.ok(propertyMatches(home(), { areas: ["middlesbrough"] }));
assert.ok(!propertyMatches(home(), { min_beds: 3 }));
assert.ok(!propertyMatches(home(), { max_rent: 600 }));
assert.ok(propertyMatches(home(), {}));
const c = criteriaFromProperty(home(), true);
assert.deepEqual(c.areas, ["TS1"]);
assert.equal(c.max_rent, 747);
assert.ok(propertyMatches(home({ id: "p2", pricePcm: "700" }), c));
assert.deepEqual(parseCriteria({ min_beds: "x", areas: ["", "TS5"], alerts: true })?.areas, ["TS5"]);
assert.equal(parseCriteria(null), null);
console.log("applicant matching: ok");
