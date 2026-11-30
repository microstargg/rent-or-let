/**
 * Reading replies without AI: strip the quoted email, then look for plain
 * words (accept, decline, done, approve), a date and time, and a £ amount.
 * Anything we cannot read with confidence is left for a person.
 */

const QUOTE_START = [
  /^On .{4,200}wrote:?\s*$/i,
  /^-{2,}\s*Original Message\s*-{2,}/i,
  /^-{2,}\s*Forwarded message/i,
  /^_{5,}\s*$/,
  /^From:\s.+/i,
  /^Sent from my (iPhone|iPad|Android|Samsung|mobile)/i,
  /^Get Outlook for /i,
  /^-- ?$/,
];

/** The new part of a reply, above the quoted original and the signature. */
export function stripQuotedReply(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith(">")) break;
    // Gmail can wrap "On Tue, 3 Dec ... <x@y> wrote:" across two lines.
    const joined = i + 1 < lines.length ? `${trimmed} ${lines[i + 1].trim()}` : trimmed;
    if (QUOTE_START.some((re) => re.test(trimmed)) || /^On .{4,200}wrote:\s*$/i.test(joined)) break;
    kept.push(line);
  }
  return kept.join("\n").trim();
}

export type ContractorAction = "accept" | "decline" | "done" | "unknown";

export interface ContractorReply {
  action: ContractorAction;
  /** A visit date and time they offered, in UK time. */
  visitAt: Date | null;
  /** False when they named a day but no time (we use 9am and say so). */
  visitTimeGiven: boolean;
  /** A £ figure: a quote before the job, the invoice amount after it. */
  amount: number | null;
}

export type ApprovalAction = "approve" | "decline" | "unknown";

const WORD = (s: string) => new RegExp(`(^|[^a-z])(${s})([^a-z]|$)`, "i");

const DECLINE_RE = WORD(
  "decline|declined|declining|reject|rejected|can'?t do|cannot do|can not do|can'?t take|cannot take|unable to|not able to|not available|unavailable|no thanks|no thank you|too busy|fully booked|pass on this|not for us|not interested"
);
const DONE_RE = WORD(
  "job done|all done|job (is )?(now )?(complete|completed|finished)|work (is )?(now )?(complete|completed|finished|done)|completed|finished|fixed it|it'?s fixed|now fixed|been fixed|repaired|sorted now|all sorted|now sorted"
);
const ACCEPT_RE = WORD(
  "accept|accepted|yes|yep|yeah|ok|okay|confirm|confirmed|happy to|will do|can do|i'?ll take|we'?ll take|count me in|book(ed)? (it )?in|sounds good|no problem|on it"
);
const APPROVE_RE = WORD("approve|approved|yes|ok|okay|go ahead|go-ahead|agreed|agree|fine|proceed|accept|accepted|happy with");
const REFUSE_RE = WORD("decline|declined|reject|rejected|no|don'?t|do not|not approved|refuse|hold off|wait|too much|too expensive");

/** A £ amount, e.g. "£120", "£1,250.50", "120 pounds". The largest one wins (totals beat line items). */
export function parseAmount(text: string): number | null {
  const found: number[] = [];
  for (const m of text.matchAll(/£\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g)) {
    found.push(Number(`${m[1].replace(/,/g, "")}.${(m[2] ?? "0").padEnd(2, "0")}`));
  }
  for (const m of text.matchAll(/\b(\d+)(?:\.(\d{1,2}))?\s*(?:pounds|gbp|quid)\b/gi)) {
    found.push(Number(`${m[1]}.${(m[2] ?? "0").padEnd(2, "0")}`));
  }
  const valid = found.filter((n) => Number.isFinite(n) && n > 0 && n < 1_000_000);
  return valid.length ? Math.max(...valid) : null;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4,
  jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};
const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

/** Today's date in the UK, as y/m/d plus weekday. */
function londonParts(now: Date): { y: number; m: number; d: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    y: Number(get("year")),
    m: Number(get("month")) - 1,
    d: Number(get("day")),
    weekday: WEEKDAYS[get("weekday").toLowerCase()] ?? 0,
  };
}

/** A UK wall-clock time as a real instant (handles BST). */
export function londonTime(y: number, m: number, d: number, hour: number, minute: number): Date {
  const guess = new Date(Date.UTC(y, m, d, hour, minute));
  const shown = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "numeric",
    hourCycle: "h23",
  }).format(guess);
  const offsetHours = Number(shown) - hour;
  const fixed = ((offsetHours % 24) + 24) % 24;
  return new Date(guess.getTime() - (fixed > 12 ? fixed - 24 : fixed) * 3_600_000);
}

function parseTime(text: string): { hour: number; minute: number } | null {
  const ampm = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/i);
  if (ampm) {
    let hour = Number(ampm[1]) % 12;
    if (/^p/i.test(ampm[3])) hour += 12;
    const minute = Number(ampm[2] ?? 0);
    if (hour < 24 && minute < 60) return { hour, minute };
  }
  const h24 = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b(?!\s*(?:\/|-|\d))/);
  if (h24) return { hour: Number(h24[1]), minute: Number(h24[2]) };
  if (/\b(noon|midday|lunchtime)\b/i.test(text)) return { hour: 12, minute: 0 };
  if (/\bfirst thing\b/i.test(text)) return { hour: 8, minute: 0 };
  return null;
}

function parseDay(text: string, now: Date): { y: number; m: number; d: number } | null {
  const today = londonParts(now);
  const t = text.toLowerCase();

  // 3/12, 03/12/2026, 3-12-26 (UK day first)
  const numeric = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (numeric) {
    const d = Number(numeric[1]);
    const m = Number(numeric[2]) - 1;
    let y = numeric[3] ? Number(numeric[3]) : today.y;
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 0 && m <= 11) {
      if (!numeric[3] && Date.UTC(y, m, d) < Date.UTC(today.y, today.m, today.d)) y += 1;
      return { y, m, d };
    }
  }

  // 3 Dec, 3rd December, Dec 3, December 3rd
  const monthNames = Object.keys(MONTHS).join("|");
  const dm = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${monthNames})\\b`));
  const md = t.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`));
  if (dm || md) {
    const d = Number(dm ? dm[1] : md![2]);
    const m = MONTHS[dm ? dm[2] : md![1]];
    let y = today.y;
    if (Date.UTC(y, m, d) < Date.UTC(today.y, today.m, today.d)) y += 1;
    if (d >= 1 && d <= 31) return { y, m, d };
  }

  if (/\btoday\b|\bthis (morning|afternoon|evening)\b|\btonight\b/.test(t)) return { y: today.y, m: today.m, d: today.d };
  if (/\btomorrow\b|\btmrw\b|\btomoz\b/.test(t)) {
    const next = new Date(Date.UTC(today.y, today.m, today.d + 1));
    return { y: next.getUTCFullYear(), m: next.getUTCMonth(), d: next.getUTCDate() };
  }

  const weekday = t.match(new RegExp(`\\b(next\\s+)?(${Object.keys(WEEKDAYS).join("|")})\\b`));
  if (weekday) {
    const target = WEEKDAYS[weekday[2]];
    let ahead = (target - today.weekday + 7) % 7;
    if (ahead === 0) ahead = 7; // "Monday" said on a Monday means next week.
    const next = new Date(Date.UTC(today.y, today.m, today.d + ahead));
    return { y: next.getUTCFullYear(), m: next.getUTCMonth(), d: next.getUTCDate() };
  }
  return null;
}

/** A visit date and time from free text, or null. Dates in the past are ignored. */
export function parseVisit(text: string, now = new Date()): { at: Date; timeGiven: boolean } | null {
  const day = parseDay(text, now);
  if (!day) return null;
  const time = parseTime(text);
  const fallbackHour = /\bafternoon\b/i.test(text) ? 13 : /\bevening\b/i.test(text) ? 17 : 9;
  const at = londonTime(day.y, day.m, day.d, time?.hour ?? fallbackHour, time?.minute ?? 0);
  if (at.getTime() < now.getTime() - 60 * 60_000) return null;
  return { at, timeGiven: Boolean(time) };
}

/** Friendly phrases that contain "no" but mean yes. */
function neutralise(text: string): string {
  return text.replace(/\bno (problem|problems|worries|bother|issue|issues|probs)\b/gi, "fine");
}

/** Subject lines from our one-click buttons, e.g. "ACCEPT", "DECLINE", "DONE". */
function subjectKeyword(subject: string): string | null {
  const m = subject.match(/\b(ACCEPT|DECLINE|DONE|APPROVE)\b/);
  return m ? m[1].toLowerCase() : null;
}

export function parseContractorReply(input: { subject: string; text: string; now?: Date }): ContractorReply {
  const body = neutralise(stripQuotedReply(input.text));
  const keyword = subjectKeyword(input.subject);
  const visit = parseVisit(body, input.now);
  const amount = parseAmount(body);

  let action: ContractorAction = "unknown";
  const declines = DECLINE_RE.test(body) || keyword === "decline";
  // "Can't do Tuesday, can do Thursday 2pm" is too easy to misread: leave it for a person.
  if (declines && visit) action = "unknown";
  else if (declines) action = "decline";
  else if ((DONE_RE.test(body) && !visit) || keyword === "done") action = "done";
  else if (ACCEPT_RE.test(body) || keyword === "accept" || visit) action = "accept";
  else if (amount != null) action = "accept"; // A quote on its own.

  return {
    action,
    visitAt: action === "accept" ? (visit?.at ?? null) : null,
    visitTimeGiven: action === "accept" ? Boolean(visit?.timeGiven) : false,
    amount,
  };
}

export function parseApprovalReply(input: { subject: string; text: string }): ApprovalAction {
  const body = neutralise(stripQuotedReply(input.text));
  const keyword = subjectKeyword(input.subject);
  if (keyword === "decline") return "decline";
  if (keyword === "approve") return "approve";
  if (/\b(don'?t|do not|not|never|won'?t)\s+(go ahead|approve|proceed|agree|happy)/i.test(body)) return "decline";
  const refuse = REFUSE_RE.test(body);
  const approve = APPROVE_RE.test(body);
  // Only trust a clear one-way answer.
  if (approve && !refuse) return "approve";
  if (refuse && !approve) return "decline";
  if (/^\s*(no|decline|declined)\b/i.test(body)) return "decline";
  if (/^\s*(yes|approve|approved|ok|go ahead)\b/i.test(body)) return "approve";
  return "unknown";
}
