import { createHmac, timingSafeEqual } from "crypto";
import { PREVIEW_TOKEN_TTL_SECONDS } from "@repo/site-core";

/**
 * Signed preview links. The platform and the public site share the agency's
 * REVALIDATE_SECRET, so the site can check a link came from the platform without a
 * database. Format: <slug>.<expiry unix seconds>.<hmac>
 */
function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(`site-preview:${payload}`).digest("base64url");
}

export function createPreviewToken(secret: string, slug: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + PREVIEW_TOKEN_TTL_SECONDS;
  const payload = `${slug}.${exp}`;
  return `${payload}.${sign(secret, payload)}`;
}

export function verifyPreviewToken(secret: string, token: string, slug: string, now = Date.now()): boolean {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [tokenSlug, exp, sig] = parts as [string, string, string];
  if (tokenSlug !== slug || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false;
  const expected = Buffer.from(sign(secret, `${tokenSlug}.${exp}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
