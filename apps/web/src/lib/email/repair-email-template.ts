/** Simple, table-based HTML for emails to tenants, contractors and landlords. */

export interface ReplyButton {
  label: string;
  /** mailto: link that opens a pre-filled reply. */
  href: string;
  tone?: "primary" | "plain";
}

export interface RepairEmail {
  agencyName: string;
  heading: string;
  /** Paragraphs of plain text. */
  paragraphs: string[];
  details?: { label: string; value: string }[];
  buttons?: ReplyButton[];
  /** Small print under the buttons, e.g. how to reply. */
  footnote?: string;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

export function renderRepairEmail(e: RepairEmail): { html: string; text: string } {
  const paras = e.paragraphs
    .map(
      (p) =>
        `<tr><td style="padding:0 0 12px;${FONT}font-size:15px;line-height:1.5;color:#111827;">${esc(p).replace(/\n/g, "<br>")}</td></tr>`
    )
    .join("");
  const details = e.details?.length
    ? `<tr><td style="padding:4px 0 16px;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #e5e7eb;border-radius:8px;">${e.details
        .map(
          (d) =>
            `<tr><td style="padding:8px 12px;${FONT}font-size:13px;color:#6b7280;width:120px;vertical-align:top;">${esc(d.label)}</td><td style="padding:8px 12px;${FONT}font-size:14px;color:#111827;">${esc(d.value).replace(/\n/g, "<br>")}</td></tr>`
        )
        .join("")}</table></td></tr>`
    : "";
  const buttons = e.buttons?.length
    ? `<tr><td style="padding:4px 0 12px;">${e.buttons
        .map((b) => {
          const primary = b.tone !== "plain";
          return `<a href="${esc(b.href)}" style="display:inline-block;margin:0 8px 8px 0;${primary ? "background:#111827;color:#ffffff;" : "background:#ffffff;color:#111827;border:1px solid #d1d5db;"}${FONT}font-size:14px;font-weight:600;text-decoration:none;padding:11px 18px;border-radius:8px;">${esc(b.label)}</a>`;
        })
        .join("")}</td></tr>`
    : "";
  const footnote = e.footnote
    ? `<tr><td style="padding:4px 0 0;${FONT}font-size:13px;line-height:1.5;color:#6b7280;">${esc(e.footnote).replace(/\n/g, "<br>")}</td></tr>`
    : "";

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f3f4f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;"><tr><td style="padding:28px 24px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:0 0 4px;${FONT}font-size:13px;color:#6b7280;">${esc(e.agencyName)}</td></tr>
<tr><td style="padding:0 0 16px;${FONT}font-size:20px;font-weight:700;color:#111827;">${esc(e.heading)}</td></tr>
${paras}${details}${buttons}${footnote}
</table></td></tr></table></td></tr></table></body></html>`;

  const text = [
    e.heading,
    "",
    ...e.paragraphs.flatMap((p) => [p, ""]),
    ...(e.details?.length ? [...e.details.map((d) => `${d.label}: ${d.value}`), ""] : []),
    ...(e.footnote ? [e.footnote, ""] : []),
    e.agencyName,
  ].join("\n");
  return { html, text };
}

/** mailto: link that replies to `address` with a set subject and starter text. */
export function mailtoReply(address: string, subject: string, body = ""): string {
  const q = [`subject=${encodeURIComponent(subject)}`];
  if (body) q.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${address}?${q.join("&")}`;
}
