import { createHmac, randomInt } from "node:crypto";

/**
 * Unambiguous 32-character Crockford-like alphabet (excludes I, O, 0, 1).
 * 10 characters provide 50 bits of entropy (~1.1e15 combinations).
 */
export const CERT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CERT_CODE_LENGTH = 10;

/**
 * Generates a cryptographically random 10-character certificate verification code.
 */
export function newCertificateCode(): string {
  let code = "";
  for (let i = 0; i < CERT_CODE_LENGTH; i += 1) {
    const idx = randomInt(0, CERT_CODE_ALPHABET.length);
    code += CERT_CODE_ALPHABET[idx];
  }
  return code;
}

/**
 * Computes a keyed HMAC-SHA256 hash of an IP address, truncated to 32 hex chars.
 */
export function ipHash(ip: string, secret: string): string {
  return createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32);
}
