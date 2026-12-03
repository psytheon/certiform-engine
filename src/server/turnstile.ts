const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_TIMEOUT_MS = 5_000;

interface TurnstileVerifyResponse {
  success?: boolean;
  "error-codes"?: string[];
}

let warnedMissingSecret = false;

/**
 * Verifies a Cloudflare Turnstile token against siteverify with a 5s timeout.
 * If TURNSTILE_SECRET is not configured, logs a warning once and returns true (dev mode).
 */
export async function verifyTurnstile(
  token: string,
  ip?: string
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET?.trim();
  if (!secret) {
    // Fail closed in production: a missing secret must never silently disable bot protection.
    if (process.env.NODE_ENV === "production") {
      console.error("[turnstile] TURNSTILE_SECRET is not set in production; rejecting submission.");
      return false;
    }
    if (!warnedMissingSecret) {
      warnedMissingSecret = true;
      console.warn(
        "[turnstile] TURNSTILE_SECRET is not set; skipping Turnstile verification (dev mode)."
      );
    }
    return true;
  }

  const trimmedToken = token.trim();
  if (!trimmedToken) {
    return false;
  }

  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", trimmedToken);
  if (ip && ip.trim().length > 0) {
    body.set("remoteip", ip.trim());
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TURNSTILE_TIMEOUT_MS);

  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(
        `[turnstile] Verification HTTP error: ${response.status} ${response.statusText}`
      );
      return false;
    }

    const data = (await response.json()) as TurnstileVerifyResponse;
    return data.success === true;
  } catch (error) {
    console.error("[turnstile] Verification request failed:", error);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
