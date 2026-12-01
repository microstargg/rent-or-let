import { getAgencyBySlug, runWithAgencyAsync } from "@repo/config/server";
import { updateStaffNotificationPrefs } from "@/lib/db/queries/notifications";
import { readUnsubscribeToken } from "@/lib/notifications/unsubscribe-token";

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f3f4f6;color:#111827;">
<main style="max-width:480px;margin:64px auto;padding:32px;background:#fff;border-radius:12px;">
<h1 style="font-size:20px;margin:0 0 12px;">${title}</h1><p style="line-height:1.5;color:#374151;margin:0;">${body}</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

async function unsubscribe(token: string | null): Promise<boolean> {
  const data = token ? readUnsubscribeToken(token) : null;
  // Applicant new-home emails use the same signing, with "enquiry:" ids (see /api/v1/public/alerts).
  if (!data || data.staffId.startsWith("enquiry:")) return false;
  let agency;
  try {
    agency = getAgencyBySlug(data.agencySlug);
  } catch {
    return false;
  }
  await runWithAgencyAsync(agency, () =>
    updateStaffNotificationPrefs(data.staffId, { digest: "off", instantEmail: false })
  );
  return true;
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Link in the email footer. Opening it only asks: email security scanners open
 * links on their own, so the change happens on the button press (a POST).
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const data = token ? readUnsubscribeToken(token) : null;
  if (!token || !data || data.staffId.startsWith("enquiry:")) {
    return page("Link not recognised", "This unsubscribe link is not valid. You can change your emails in Settings, Notifications.", 400);
  }
  return page(
    "Stop Let Flow emails?",
    `You'll stop getting the morning email and instant emails. Notifications still appear in the bell inside Let Flow.</p>
<form method="post" action="?token=${escapeAttr(encodeURIComponent(token))}" style="margin-top:20px;"><input type="hidden" name="confirm" value="1">
<button type="submit" style="background:#111827;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-size:15px;cursor:pointer;">Unsubscribe</button></form><p style="display:none">`
  );
}

/** The button above, or one-click unsubscribe from mail clients (RFC 8058). */
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const ok = await unsubscribe(token);
  const form = await request.formData().catch(() => null);
  if (form?.get("confirm") === "1") {
    return ok
      ? page(
          "You're unsubscribed",
          "You won't get the morning email or instant emails any more. Notifications still appear in the bell inside Let Flow, and you can switch emails back on in Settings, Notifications."
        )
      : page("Link not recognised", "This unsubscribe link is not valid. You can change your emails in Settings, Notifications.", 400);
  }
  return new Response(null, { status: ok ? 200 : 400 });
}
