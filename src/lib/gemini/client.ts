import { GoogleGenAI } from "@google/genai";

const DEPRECATED_MODELS = new Set([
  "gemini-1.5-flash",
  "gemini-1.5-pro",
  "gemini-pro",
  "gemini-2.0-flash",
  "gemini-2.0-pro",
  "gemini-2.0-flash-thinking",
]);

const MODEL_ALIASES: Record<string, string> = {
  "gemini flash": "gemini-4-hydrogen",
  "gemini 4 flash": "gemini-4-hydrogen",
  "gemini-4-flash": "gemini-4-hydrogen",
  "gemini hydrogen": "gemini-4-hydrogen",
  "gemini 4 hydrogen": "gemini-4-hydrogen",
  "gemini lite": "gemini-3.5-flash-lite",
  "flash lite": "gemini-3.5-flash-lite",
  "gemini pro": "gemini-4-neon",
  "gemini 4": "gemini-4-neon",
  "gemini neon": "gemini-4-neon",
  "gemini 4 neon": "gemini-4-neon",
  "gemini carbon": "gemini-4-carbon",
  "gemini 4 carbon": "gemini-4-carbon",
  "gemini argon": "gemini-4-argon",
  "gemini 4 argon": "gemini-4-argon",
};

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export function getGeminiModel(): string {
  const raw = (process.env.GEMINI_MODEL || "").trim().replace(/^models\//i, "");
  if (!raw || raw.toLowerCase().startsWith("your_")) {
    return DEFAULT_GEMINI_MODEL;
  }
  const lower = raw.toLowerCase();
  if (DEPRECATED_MODELS.has(lower)) {
    return DEFAULT_GEMINI_MODEL;
  }
  if (MODEL_ALIASES[lower]) {
    return MODEL_ALIASES[lower];
  }
  return raw;
}

export function getGeminiApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key || key === "your_gemini_api_key_here") {
    return null;
  }
  return key;
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const raw = err instanceof Error ? err.message : String(err);
      const isTransient =
        raw.includes("429") ||
        raw.includes("RESOURCE_EXHAUSTED") ||
        raw.includes("503") ||
        raw.includes("502") ||
        raw.includes("504") ||
        raw.includes("500") ||
        raw.includes("UNAVAILABLE") ||
        raw.includes("DEADLINE_EXCEEDED") ||
        raw.includes("ETIMEDOUT") ||
        raw.includes("ECONNRESET") ||
        raw.includes("fetch failed");
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const jitterMs = Math.floor(Math.random() * 200);
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt + jitterMs));
    }
  }
  throw lastErr;
}

export async function callWithModelFallback<T>(
  primaryModel: string,
  fn: (modelName: string) => Promise<T>
): Promise<T> {
  try {
    return await withGeminiRetry(() => fn(primaryModel));
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const shouldFallback =
      raw.includes("NOT_FOUND") ||
      raw.includes("404") ||
      raw.includes("503") ||
      raw.includes("UNAVAILABLE");
    if (shouldFallback && primaryModel !== DEFAULT_GEMINI_MODEL) {
      return await withGeminiRetry(() => fn(DEFAULT_GEMINI_MODEL));
    }
    throw err;
  }
}

export function formatGeminiError(err: unknown): { message: string; status: number } {
  const raw = err instanceof Error ? err.message : String(err);

  if (
    raw.includes("API_KEY_INVALID") ||
    raw.includes("API key not valid") ||
    raw.includes("PERMISSION_DENIED")
  ) {
    return {
      status: 403,
      message:
        "Aura could not authenticate with Gemini (invalid or unauthorized API key). Please verify or select your GEMINI_API_KEY in the Settings > Secrets panel.",
    };
  }

  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      message:
        "Gemini API rate limit or quota was exceeded. Please wait a moment and try again, or check your API key quota in Settings > Secrets.",
    };
  }

  if (raw.includes("NOT_FOUND") || raw.includes("404")) {
    return {
      status: 404,
      message:
        "The configured Gemini model was not found. Clear GEMINI_MODEL in Settings > Secrets to use the default model (gemini-4-hydrogen).",
    };
  }

  // Extract clean message if SDK returned stringified JSON error body
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return {
        status: parsed.error.code && parsed.error.code >= 400 && parsed.error.code < 600 ? parsed.error.code : 500,
        message: parsed.error.message,
      };
    }
  } catch {
    // raw is already plain text
  }

  return {
    status: 500,
    message: raw || "Failed to reach Gemini API.",
  };
}
