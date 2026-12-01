import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { currentAgencyId, ensureAgency } from "@/lib/db/agency-scope";
import { requestInfo } from "@/lib/request-info";

export interface RateLimit {
  /** Requests allowed per window, per visitor. */
  limit: number;
  windowSeconds: number;
}

/** Public website forms: plenty for a real person, too few to flood the office. */
export const FORM_LIMIT: RateLimit = { limit: 5, windowSeconds: 10 * 60 };

/**
 * True when this visitor has gone over the limit for `scope`. Counted in the agency's
 * database (rate_limits, drizzle/0027) by a hash of the IP, so no IP address is
 * stored. Fails open: a database hiccup never blocks a genuine enquiry.
 */
export async function isRateLimited(request: Request, scope: string, rule: RateLimit = FORM_LIMIT): Promise<boolean> {
  return isIpRateLimited(requestInfo(request).ip, scope, rule);
}

export async function isIpRateLimited(ip: string | null, scope: string, rule: RateLimit = FORM_LIMIT): Promise<boolean> {
  if (!ip) return false;
  try {
    await ensureAgency();
    const visitor = createHash("sha256").update(`${currentAgencyId()}:${ip}`).digest("hex").slice(0, 32);
    const key = `${scope}:${currentAgencyId()}:${visitor}`;
    const seconds = Math.max(1, Math.floor(rule.windowSeconds));
    const result = await db.execute(sql`
      INSERT INTO rate_limits (key, hits, window_start) VALUES (${key}, 1, now())
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${seconds}) THEN 1 ELSE rate_limits.hits + 1 END,
        window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => ${seconds}) THEN now() ELSE rate_limits.window_start END
      RETURNING hits`);
    const rows = (result as unknown as { rows?: Array<{ hits: number }> }).rows ?? (result as unknown as Array<{ hits: number }>);
    const hits = Number(rows?.[0]?.hits ?? 0);
    // Now and then, clear out old counters.
    if (Math.random() < 0.01) {
      await db.execute(sql`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`);
    }
    return hits > rule.limit;
  } catch (err) {
    console.error("[rate-limit] check failed", err);
    return false;
  }
}

export function tooManyRequests(): NextResponse {
  return NextResponse.json(
    { error: "Too many requests. Please wait a few minutes and try again." },
    { status: 429, headers: { "Retry-After": "600" } }
  );
}
