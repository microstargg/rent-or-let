import { getAgencyBySlug, runWithAgencyAsync } from "@repo/config/server";
import { readUnsubscribeToken } from "@/lib/notifications/unsubscribe-token";
import { stopAlerts } from "@/lib/lettings/applicant-matching";

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f3f4f6;color:#111827;">
<main style="max-width:480px;margin:64px auto;padding:32px;background:#fff;border-radius:12px;">
<h1 style="font-size:20px;margin:0 0 12px;">${title}</h1><p style="line-height:1.5;color:#374151;margin:0;">${body}</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** New-home emails to applicants: the stop link signs "enquiry:<id>". */
async function stop(token: string | null): Promise<boolean> {
  const data = token ? readUnsubscribeToken(token) : null;
  if (!data || !data.staffId.startsWith("enquiry:")) return false;
  let agency;
  try {
    agency = getAgencyBySlug(data.agencySlug);
  } catch {
    return false;
  }
  return runWithAgencyAsync(agency, () => stopAlerts(data.staffId.slice("enquiry:".length)));
}

export async function GET(request: Request) {
  const ok = await stop(new URL(request.url).searchParams.get("token"));
  if (!ok) return page("Link not recognised", "This link is not valid. Reply to any of our emails and we'll take you off the list.", 400);
  return page("Done", "You won't get any more emails about new homes. Good luck with the move.");
}

/** One-click unsubscribe from mail clients (RFC 8058). */
export async function POST(request: Request) {
  const ok = await stop(new URL(request.url).searchParams.get("token"));
  return new Response(null, { status: ok ? 200 : 400 });
}
