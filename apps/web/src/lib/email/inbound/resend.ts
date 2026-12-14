import { createHmac, timingSafeEqual } from "crypto";

/**
 * Resend inbound email ("email.received" webhooks).
 *
 * The webhook only carries metadata (sender, recipients, subject, attachment
 * names). The body and attachments are fetched from Resend's Receiving API:
 *   GET /emails/receiving/{id}              -> text, html, headers, authentication
 *   GET /emails/receiving/{id}/attachments  -> signed download_url per file
 */

export interface ReceivedWebhookData {
  email_id: string;
  from: string;
  to: string[] | string;
  cc?: string[];
  subject?: string;
  message_id?: string;
  attachments?: { id: string; filename: string; content_type: string }[];
}

export interface ReceivedEmail {
  id: string;
  from: string;
  /** Display name from the From header, when there is one. */
  fromName: string | null;
  to: string[];
  subject: string;
  text: string;
  html: string | null;
  headers: Record<string, string>;
  /** spf / dkim / dmarc results from Resend's receiving server, when known. */
  authentication: { spf?: string; dkim?: string; dmarc?: string } | null;
  attachments: { id: string; filename: string; contentType: string; size: number }[];
}

const MAX_SKEW_SECONDS = 5 * 60;

/**
 * Check a Svix signature (Resend signs webhooks with Svix).
 * Signed content is `${svix-id}.${svix-timestamp}.${raw body}`, HMAC-SHA256 with the
 * base64 part of the `whsec_...` secret; the header holds one or more `v1,<base64>`.
 */
export function verifySvixSignature(opts: {
  secret: string;
  body: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  now?: number;
}): boolean {
  const { id, timestamp, signature } = opts;
  if (!id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const nowSeconds = Math.floor((opts.now ?? Date.now()) / 1000);
  if (Math.abs(nowSeconds - ts) > MAX_SKEW_SECONDS) return false;

  const key = Buffer.from(opts.secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${opts.body}`).digest();
  for (const part of signature.split(" ")) {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) continue;
    const given = Buffer.from(sig, "base64");
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  return false;
}

function apiKey(): string | null {
  return process.env.RESEND_API_KEY?.trim() || null;
}

async function resendGet<T>(path: string): Promise<T> {
  const key = apiKey();
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const res = await fetch(`https://api.resend.com${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Resend ${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

/** "Jo Bloggs <jo@x.com>" -> { email, name } */
export function parseAddress(value: string): { email: string; name: string | null } {
  const angle = value.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (angle) return { email: angle[2].trim().toLowerCase(), name: angle[1].trim() || null };
  return { email: value.trim().toLowerCase(), name: null };
}

/** Rough text version of an HTML email, for when a sender only sends HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d|blockquote)>/gi, "\n")
    .replace(/<blockquote[\s\S]*?>/gi, "\n> ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&pound;/g, "£")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function fetchReceivedEmail(id: string): Promise<ReceivedEmail> {
  const raw = await resendGet<{
    id: string;
    from: string;
    to: string[];
    subject: string | null;
    text: string | null;
    html: string | null;
    headers: Record<string, string> | null;
    authentication?: { spf?: string; dkim?: string; dmarc?: string } | null;
    attachments?: { id: string; filename: string; content_type: string; size: number }[];
  }>(`/emails/receiving/${encodeURIComponent(id)}?html_format=cid`);
  const headers = raw.headers ?? {};
  const fromHeader = headers.from ?? headers.From ?? raw.from;
  const parsed = parseAddress(fromHeader);
  return {
    id: raw.id,
    from: parseAddress(raw.from).email,
    fromName: parsed.name,
    to: raw.to ?? [],
    subject: raw.subject ?? "",
    text: raw.text?.trim() ? raw.text : raw.html ? htmlToText(raw.html) : "",
    html: raw.html,
    headers,
    authentication: raw.authentication ?? null,
    attachments: (raw.attachments ?? []).map((a) => ({
      id: a.id,
      filename: a.filename,
      contentType: a.content_type,
      size: a.size,
    })),
  };
}

export interface DownloadedAttachment {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/** Files people attach (photos, invoices). Inline images in signatures are skipped. */
export async function downloadAttachments(
  emailId: string,
  opts: {
    maxBytes: number;
    maxFiles: number;
    /** Which files to take. Default: photos and PDFs that aren't signature logos. */
    accept?: (a: { filename: string; contentType: string; size: number; inline: boolean }) => boolean;
  }
): Promise<DownloadedAttachment[]> {
  const list = await resendGet<{
    data: {
      filename: string;
      size: number;
      content_type: string;
      content_disposition: string | null;
      download_url: string;
    }[];
  }>(`/emails/receiving/${encodeURIComponent(emailId)}/attachments`);
  const accept =
    opts.accept ??
    ((a: { contentType: string; size: number; inline: boolean }) =>
      /^(image\/|application\/pdf)/i.test(a.contentType) &&
      // Logos in signatures are tiny inline images.
      !(a.inline && a.size < 20_000));
  const wanted = (list.data ?? []).filter(
    (a) =>
      a.size <= opts.maxBytes &&
      accept({
        filename: a.filename ?? "",
        contentType: a.content_type ?? "",
        size: a.size,
        inline: a.content_disposition === "inline",
      })
  );
  const out: DownloadedAttachment[] = [];
  for (const a of wanted.slice(0, opts.maxFiles)) {
    const res = await fetch(a.download_url, { cache: "no-store" });
    if (!res.ok) continue;
    out.push({
      filename: a.filename || "attachment",
      contentType: a.content_type,
      bytes: new Uint8Array(await res.arrayBuffer()),
    });
  }
  return out;
}

/** Out-of-office and other robot mail: never act on it or answer it. */
export function isAutoReply(email: Pick<ReceivedEmail, "headers" | "subject">): boolean {
  const h = Object.fromEntries(Object.entries(email.headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  if (h["auto-submitted"] && h["auto-submitted"].toLowerCase() !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"] || h["x-auto-response-suppress"]?.match(/all|oof/i)) return true;
  if (/^(bulk|junk|list|auto_reply)$/i.test(h["precedence"] ?? "")) return true;
  return /^(auto(matic)?[ -]?reply|out of (the )?office|autoreply|undeliverable|delivery status notification)/i.test(
    email.subject.trim()
  );
}

/** True only when the receiving server says SPF and DKIM both failed. */
export function looksSpoofed(email: Pick<ReceivedEmail, "authentication">): boolean {
  const a = email.authentication;
  if (!a) return false;
  return a.spf === "fail" && a.dkim === "fail";
}
