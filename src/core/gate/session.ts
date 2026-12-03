import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export interface SessionPayload {
  v: 1;
  slug: string;
  exp: number;
  nonce: string;
  codeOk: boolean;
  codeTries: number;
}

const SESSION_COOKIE_PREFIX = "cf_s_";
const NONCE_BYTES = 16;

function computeSessionMac(secret: string, encodedPayload: string): string {
  return createHmac("sha256", secret)
    .update(`sess|${encodedPayload}`, "utf8")
    .digest("base64url");
}

function isValidSessionPayload(value: unknown): value is SessionPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate.v === 1 &&
    typeof candidate.slug === "string" &&
    candidate.slug.length > 0 &&
    typeof candidate.exp === "number" &&
    Number.isFinite(candidate.exp) &&
    typeof candidate.nonce === "string" &&
    candidate.nonce.length > 0 &&
    typeof candidate.codeOk === "boolean" &&
    typeof candidate.codeTries === "number" &&
    Number.isInteger(candidate.codeTries) &&
    candidate.codeTries >= 0
  );
}

/**
 * Creates a signed stateless session cookie value:
 * `base64url(JSON) + "." + base64url(HMAC-SHA256(secret, "sess|" + base64urlJSON))`.
 */
export function signSession(secret: string, payload: SessionPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const mac = computeSessionMac(secret, encodedPayload);
  return `${encodedPayload}.${mac}`;
}

/**
 * Verifies a signed session cookie value using constant-time MAC comparison.
 * Validates schema version `v === 1`, slug match, and `exp > nowMs`.
 * Never throws on malformed or garbage input.
 */
export function verifySession(
  secret: string,
  value: string,
  slug: string,
  nowMs: number
): SessionPayload | null {
  try {
    if (
      typeof secret !== "string" ||
      typeof value !== "string" ||
      typeof slug !== "string" ||
      !Number.isFinite(nowMs) ||
      value.length === 0
    ) {
      return null;
    }

    const dotIdx = value.indexOf(".");
    if (dotIdx <= 0 || dotIdx !== value.lastIndexOf(".")) {
      return null;
    }

    const encodedPayload = value.slice(0, dotIdx);
    const providedMac = value.slice(dotIdx + 1);
    if (providedMac.length === 0) {
      return null;
    }

    const expectedMac = computeSessionMac(secret, encodedPayload);
    const providedBuf = Buffer.from(providedMac, "utf8");
    const expectedBuf = Buffer.from(expectedMac, "utf8");
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return null;
    }

    const jsonText = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(jsonText);
    if (!isValidSessionPayload(parsed)) {
      return null;
    }

    if (parsed.slug !== slug || parsed.exp <= nowMs) {
      return null;
    }

    return {
      v: 1,
      slug: parsed.slug,
      exp: parsed.exp,
      nonce: parsed.nonce,
      codeOk: parsed.codeOk,
      codeTries: parsed.codeTries,
    };
  } catch {
    return null;
  }
}

/**
 * Creates a fresh session payload with a 16-byte random base64url nonce.
 */
export function newSession(
  slug: string,
  nowMs: number,
  sessionMin: number
): SessionPayload {
  return {
    v: 1,
    slug,
    exp: nowMs + sessionMin * 60 * 1000,
    nonce: randomBytes(NONCE_BYTES).toString("base64url"),
    codeOk: false,
    codeTries: 0,
  };
}

/**
 * Returns the cookie name for an event's gate session.
 */
export function sessionCookieName(slug: string): string {
  return `${SESSION_COOKIE_PREFIX}${slug}`;
}
