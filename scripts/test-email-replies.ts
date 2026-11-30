/**
 * Reading contractor and landlord email replies, and webhook signatures (no database).
 * npx tsx --conditions=react-server scripts/test-email-replies.ts
 */
import assert from "node:assert/strict";
import { createHmac } from "crypto";
import { parseContractorReply, parseApprovalReply, stripQuotedReply, parseVisit, parseAmount } from "../apps/web/src/lib/email/inbound/reply-parse";
import { verifySvixSignature, htmlToText, isAutoReply } from "../apps/web/src/lib/email/inbound/resend";

const now = new Date("2026-11-29T14:00:00Z"); // Sunday
const fmt = (d: Date | null) => d ? d.toLocaleString("en-GB", { timeZone: "Europe/London" }) : null;
const c = (subject: string, text: string) => { const r = parseContractorReply({ subject, text, now }); return { ...r, visitAt: fmt(r.visitAt) }; };

const quoted = "Yes I can do Tuesday 10am\n\nOn Sun, 29 Nov 2026 at 14:00, PMS <reply+pms.abc@in.x> wrote:\n> We have a job for you\n> Done";
assert.equal(stripQuotedReply(quoted), "Yes I can do Tuesday 10am");
let r = c("Re: New job: Leaking tap (R-1234)", quoted);
assert.equal(r.action, "accept"); assert.equal(r.visitAt, "01/12/2026, 10:00:00");
r = c("Re: x", "Sorry mate can't do it, too busy this week"); assert.equal(r.action, "decline");
r = c("Re: x", "Job done, £120 invoice attached"); assert.equal(r.action, "done"); assert.equal(r.amount, 120);
r = c("DONE R-1234", "Job done. Invoice amount: £1,250.50"); assert.equal(r.action, "done"); assert.equal(r.amount, 1250.5);
r = c("ACCEPT R-1234", "Yes, I can do this on (day and time): 3/12 2:30pm"); assert.equal(r.action, "accept"); assert.equal(r.visitAt, "03/12/2026, 14:30:00");
r = c("Re: x", "Can do tomorrow morning"); assert.equal(r.action, "accept"); assert.equal(r.visitAt, "30/11/2026, 09:00:00"); assert.equal(r.visitTimeGiven, false);
r = c("Re: x", "Can't do Tuesday but can do Thursday 2pm"); assert.equal(r.action, "unknown");
r = c("Re: x", "Quote is £350 for the full job"); assert.equal(r.action, "accept"); assert.equal(r.amount, 350); assert.equal(r.visitAt, null);
r = c("Re: x", "What's the access like? Is there parking?"); assert.equal(r.action, "unknown");
r = c("Re: x", "fixed price of £200, can go 5th December at 11:15"); assert.equal(r.action, "accept"); assert.equal(r.visitAt, "05/12/2026, 11:15:00");
r = c("Re: x", "Yes no problem, Monday"); assert.equal(r.action, "accept"); assert.equal(r.visitAt, "30/11/2026, 09:00:00");
// BST
const v = parseVisit("15 June 10am", now)!; assert.equal(v.at.toISOString(), "2027-06-15T09:00:00.000Z");
assert.equal(parseAmount("labour £80 parts £40 total £120"), 120);

const a = (t: string, s = "Re: Please approve") => parseApprovalReply({ subject: s, text: t });
assert.equal(a("Yes go ahead"), "approve");
assert.equal(a("No problem, go ahead"), "approve");
assert.equal(a("No, that's too much"), "decline");
assert.equal(a("I approve this repair.", "APPROVE R-1"), "approve");
assert.equal(a("Can you get another quote first?"), "unknown");
assert.equal(a("Don't go ahead yet"), "decline");

const secret = "whsec_" + Buffer.from("supersecretkey123").toString("base64");
const body = '{"type":"email.received"}';
const ts = String(Math.floor(Date.now() / 1000));
const sig = createHmac("sha256", Buffer.from("supersecretkey123")).update(`msg_1.${ts}.${body}`).digest("base64");
assert.equal(verifySvixSignature({ secret, body, id: "msg_1", timestamp: ts, signature: `v1,${sig}` }), true);
assert.equal(verifySvixSignature({ secret, body: body + " ", id: "msg_1", timestamp: ts, signature: `v1,${sig}` }), false);
assert.equal(verifySvixSignature({ secret, body, id: "msg_1", timestamp: "1000", signature: `v1,${sig}` }), false);
assert.equal(htmlToText("<p>Yes &amp; Tuesday</p><blockquote>old</blockquote>").startsWith("Yes & Tuesday"), true);
assert.equal(isAutoReply({ headers: { "Auto-Submitted": "auto-replied" }, subject: "Re: x" }), true);
assert.equal(isAutoReply({ headers: {}, subject: "Out of Office: back Monday" }), true);
assert.equal(isAutoReply({ headers: {}, subject: "Re: New job" }), false);
console.log("all passed");
