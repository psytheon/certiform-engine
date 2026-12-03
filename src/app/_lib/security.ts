import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const CERT_CODE_REGEX = /^[A-Z2-9]{10}$/;

/**
 * Compares two secrets in constant time using SHA-256 digests so neither
 * secret length nor prefix bytes leak via timing side channels.
 */
export function timingSafeSecretEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const providedDigest = createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Per-event projector key, derived from ADMIN_KEY. A projector link only opens the
 * QR screen of its own event (a demo link shared for testing cannot be edited to
 * show a real event's QR), and ADMIN_KEY itself never leaves the organiser's PC.
 */
export function presenterKey(adminKey: string, slug: string): string {
  return createHmac("sha256", adminKey)
    .update(`present:${slug}`, "utf8")
    .digest("base64url")
    .slice(0, 32);
}

export function isValidPresenterKey(
  provided: string | null | undefined,
  adminKey: string,
  slug: string
): boolean {
  return timingSafeSecretEqual(provided ?? "", presenterKey(adminKey, slug));
}

/** httpOnly cookie that holds the projector key, so it is not shown in the address bar. */
export function presenterCookieName(slug: string): string {
  return `cf_pk_${slug}`;
}

/** How long a projector stays authorised after opening its link. */
export const PRESENTER_COOKIE_MAX_AGE_SEC = 24 * 60 * 60;
