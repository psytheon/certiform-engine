import { createHash, timingSafeEqual } from "node:crypto";

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

export const MAX_VERBAL_TRIES = 5;

/**
 * Hashes a verbal event code with SHA-256 after NFKC normalization, trimming,
 * and locale-independent uppercasing.
 */
export function hashVerbalCode(code: string): string {
  const normalized = code.normalize("NFKC").trim().toUpperCase();
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

/**
 * Checks a user-entered verbal code against an expected SHA-256 hex digest
 * using constant-time comparison.
 */
export function checkVerbalCode(
  input: string,
  expectedHashHex: string
): boolean {
  if (typeof input !== "string" || typeof expectedHashHex !== "string") {
    return false;
  }

  const normalizedExpected = expectedHashHex.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedExpected)) {
    return false;
  }

  const actualHashHex = hashVerbalCode(input);
  const actualBuf = Buffer.from(actualHashHex, "hex");
  const expectedBuf = Buffer.from(normalizedExpected, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Returns the environment variable key that stores the verbal code hash for a slug.
 */
export function verbalEnvKey(slug: string): string {
  return `VERBAL_CODE_HASH_${slug.toUpperCase().replace(/-/g, "_")}`;
}
