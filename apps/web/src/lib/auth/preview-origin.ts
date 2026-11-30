/**
 * Vercel preview deployments sign in against the demo agency's Neon Auth, which
 * rejects any origin that isn't on its trusted-domain list. Every PR branch gets
 * a new preview URL, so in previews we add the deployment's own URL to that list
 * through the Neon API the first time someone signs in.
 *
 * Needs NEON_API_KEY (Preview environment only). PREVIEW_NEON_PROJECT_ID and
 * PREVIEW_NEON_BRANCH_ID pick the Neon Auth to update; they default to the
 * letflow-demo project. Without an API key this does nothing.
 */

const DEFAULT_PROJECT_ID = "falling-breeze-86125567";
const DEFAULT_BRANCH_ID = "br-snowy-glitter-zawi373n";

const registered = new Map<string, Promise<void>>();

function originOf(host: string | undefined): string | null {
  const value = host?.trim();
  return value ? `https://${value.replace(/^https?:\/\//, "").replace(/\/+$/, "")}` : null;
}

/** Origins that belong to this deployment: its branch URL and its own deployment URL. */
function deploymentOrigins(): string[] {
  return [originOf(process.env.VERCEL_BRANCH_URL), originOf(process.env.VERCEL_URL)].filter(
    (origin): origin is string => Boolean(origin)
  );
}

async function addTrustedDomain(origin: string): Promise<void> {
  const apiKey = process.env.NEON_API_KEY?.trim();
  if (!apiKey) return;
  const projectId = process.env.PREVIEW_NEON_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
  const branchId = process.env.PREVIEW_NEON_BRANCH_ID?.trim() || DEFAULT_BRANCH_ID;

  const response = await fetch(
    `https://console.neon.tech/api/v2/projects/${projectId}/branches/${branchId}/auth/domains`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ domain: origin, auth_provider: "better_auth" }),
    }
  );
  if (response.ok) return;
  const text = await response.text().catch(() => "");
  if (/already exists/i.test(text)) return;
  throw new Error(`Neon returned ${response.status}: ${text.slice(0, 200)}`);
}

/**
 * In a Vercel preview, makes sure the origin the visitor is using is trusted by
 * Neon Auth. Only this deployment's own URLs are ever added, never an arbitrary
 * Origin header. Safe to call on every sign-in; each origin is sent once per
 * server instance, and failures are logged rather than thrown.
 */
export async function ensurePreviewOriginTrusted(requestOrigin?: string | null): Promise<void> {
  if (process.env.VERCEL_ENV !== "preview" || !process.env.NEON_API_KEY?.trim()) return;

  const own = deploymentOrigins();
  const wanted = new Set<string>();
  const branchOrigin = originOf(process.env.VERCEL_BRANCH_URL);
  if (branchOrigin) wanted.add(branchOrigin);
  const current = requestOrigin?.trim().replace(/\/+$/, "").toLowerCase();
  if (current && own.includes(current)) wanted.add(current);

  await Promise.all(
    [...wanted].map((origin) => {
      let pending = registered.get(origin);
      if (!pending) {
        pending = addTrustedDomain(origin).catch((error: unknown) => {
          registered.delete(origin);
          console.error(
            `Could not add ${origin} to Neon Auth trusted domains:`,
            error instanceof Error ? error.message : error
          );
        });
        registered.set(origin, pending);
      }
      return pending;
    })
  );
}
