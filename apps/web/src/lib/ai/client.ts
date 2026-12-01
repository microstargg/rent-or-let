import { generateObject, generateText, type LanguageModel } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { z } from "zod";
import { demoAiEnabled, inDemoAgency } from "@/lib/demo/server";

/** Gemini Flash. Swap via AI_MODEL. */
const GOOGLE_FLASH_MODEL = "gemini-3.6-flash";
/** Vercel AI Gateway slug when no Google key is set (Vercel deploy / paid path). */
const GATEWAY_MODEL = `google/${GOOGLE_FLASH_MODEL}`;

/** IDs Google has retired for new AI Studio keys — remap so leftover env vars cannot keep 2.5 live. */
const RETIRED_GOOGLE_MODELS: Record<string, string> = {
  "gemini-2.5-flash": GOOGLE_FLASH_MODEL,
  "gemini-2.5-flash-lite": GOOGLE_FLASH_MODEL,
  "gemini-2.5-pro": GOOGLE_FLASH_MODEL,
  "gemini-2.0-flash": GOOGLE_FLASH_MODEL,
  "gemini-2.0-flash-001": GOOGLE_FLASH_MODEL,
};

export function resolveGoogleModelId(requested?: string | null): string {
  const raw = (requested?.trim() || GOOGLE_FLASH_MODEL).replace(/^google\//, "");
  return RETIRED_GOOGLE_MODELS[raw] ?? raw;
}

function googleApiKey(): string | undefined {
  return process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
}

function gatewayConfigured(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim());
}

/**
 * Master switch. AI stays off unless AI_FEATURES_ENABLED=true: during the free PMS
 * trial there's no paid AI plan, and free tiers can't be used with client data.
 */
export function aiFeaturesEnabled(): boolean {
  return process.env.AI_FEATURES_ENABLED?.trim() === "true";
}

export function isAiConfigured(): boolean {
  if (!aiFeaturesEnabled()) return false;
  if (inDemoAgency() && !demoAiEnabled()) return false;
  return Boolean(googleApiKey() || gatewayConfigured());
}

export const AI_TRIAL_MESSAGE = "AI features are switched off during the trial.";

export function aiUnavailableMessage(): string {
  if (!aiFeaturesEnabled()) return AI_TRIAL_MESSAGE;
  if (inDemoAgency()) return "AI assist is switched off in the demo.";
  return "AI is not configured. Deploy on Vercel to use AI Gateway, set AI_GATEWAY_API_KEY, or add a paid Gemini API key as GOOGLE_GENERATIVE_AI_API_KEY.";
}

/**
 * Vercel AI SDK model. Uses a direct Google key when present, otherwise routes
 * `provider/model` strings through AI Gateway. The Google key must belong to a
 * project with billing on: Google's terms only allow paid Gemini API services in
 * apps used by people in the UK.
 */
function resolveModel(): LanguageModel | string {
  const override = process.env.AI_MODEL?.trim();
  const googleKey = googleApiKey();

  if (googleKey) {
    const google = createGoogleGenerativeAI({ apiKey: googleKey });
    return google(resolveGoogleModelId(override));
  }

  if (!override) return GATEWAY_MODEL;
  const googleId = resolveGoogleModelId(override);
  return override.startsWith("google/") || !override.includes("/")
    ? `google/${googleId}`
    : override;
}

/** Prompts hold tenant and landlord data: never route them to a provider that trains on them. */
const PROVIDER_OPTIONS = { gateway: { disallowPromptTraining: true } };

export async function generateAiText(prompt: string, system?: string): Promise<string> {
  if (!isAiConfigured()) throw new Error(aiUnavailableMessage());
  const { text } = await generateText({
    model: resolveModel(),
    providerOptions: PROVIDER_OPTIONS,
    system,
    prompt,
  });
  return text.trim();
}

export async function generateAiObject<T>(opts: {
  schema: z.ZodType<T>;
  prompt: string;
  system?: string;
}): Promise<T> {
  if (!isAiConfigured()) throw new Error(aiUnavailableMessage());
  const { object } = await generateObject({
    model: resolveModel(),
    providerOptions: PROVIDER_OPTIONS,
    schema: opts.schema,
    system: opts.system,
    prompt: opts.prompt,
  });
  return object;
}

/** Structured output from a document (e.g. a PDF bank statement) plus instructions. */
export async function generateAiObjectFromFile<T>(opts: {
  schema: z.ZodType<T>;
  prompt: string;
  system?: string;
  file: { data: Uint8Array; mediaType: string; filename?: string };
}): Promise<T> {
  if (!isAiConfigured()) throw new Error(aiUnavailableMessage());
  const { object } = await generateObject({
    model: resolveModel(),
    providerOptions: PROVIDER_OPTIONS,
    schema: opts.schema,
    system: opts.system,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: opts.prompt },
          {
            type: "file",
            data: opts.file.data,
            mediaType: opts.file.mediaType,
            filename: opts.file.filename,
          },
        ],
      },
    ],
  });
  return object;
}
