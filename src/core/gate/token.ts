import { createHmac, timingSafeEqual } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOKEN_MAC_LENGTH = 16;
const SLOT_REGEX = /^(0|[1-9]\d*)$/;

/**
 * Encodes bytes as unpadded uppercase RFC 4648 Base32.
 */
function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += BASE32_ALPHABET[(value >>> bits) & 31];
      value &= (1 << bits) - 1;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Computes the current rotating time slot index for the given timestamp and period.
 */
export function currentSlot(nowMs: number, periodSec: number): number {
  if (!Number.isFinite(nowMs)) {
    throw new RangeError("nowMs must be a finite number");
  }
  if (!Number.isFinite(periodSec) || periodSec <= 0) {
    throw new RangeError("periodSec must be a positive finite number");
  }
  return Math.floor(nowMs / (periodSec * 1000));
}

/**
 * Generates a rotating QR token in the format `${slot}.${mac}` where `mac` is
 * the first 16 characters of unpadded uppercase RFC 4648 Base32 of HMAC-SHA256.
 */
export function makeToken(secret: string, slug: string, slot: number): string {
  if (!Number.isSafeInteger(slot) || slot < 0) {
    throw new RangeError("slot must be a non-negative safe integer");
  }
  const digest = createHmac("sha256", secret)
    .update(`qr|${slug}|${slot}`, "utf8")
    .digest();
  const mac = encodeBase32(digest).slice(0, TOKEN_MAC_LENGTH);
  return `${slot}.${mac}`;
}

/**
 * Verifies a rotating QR token against the current slot and up to `acceptPrevious`
 * preceding slots using constant-time comparison. Rejects future slots and malformed input.
 */
export function verifyToken(
  secret: string,
  slug: string,
  token: string,
  nowMs: number,
  periodSec: number,
  acceptPrevious = 1
): boolean {
  if (
    typeof token !== "string" ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(periodSec) ||
    periodSec <= 0 ||
    !Number.isInteger(acceptPrevious) ||
    acceptPrevious < 0
  ) {
    return false;
  }

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) {
    return false;
  }

  const slotStr = token.slice(0, dotIdx);
  const providedMac = token.slice(dotIdx + 1);
  if (providedMac.length === 0 || !SLOT_REGEX.test(slotStr)) {
    return false;
  }

  const slot = Number(slotStr);
  if (!Number.isSafeInteger(slot) || slot < 0) {
    return false;
  }

  const nowSlot = currentSlot(nowMs, periodSec);
  if (slot > nowSlot || slot < nowSlot - acceptPrevious) {
    return false;
  }

  const expectedToken = makeToken(secret, slug, slot);
  const expectedMac = expectedToken.slice(expectedToken.indexOf(".") + 1);

  const providedBuf = Buffer.from(providedMac, "utf8");
  const expectedBuf = Buffer.from(expectedMac, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Returns the number of whole seconds remaining until the next QR slot begins.
 */
export function secondsUntilNextSlot(nowMs: number, periodSec: number): number {
  const slot = currentSlot(nowMs, periodSec);
  const nextSlotMs = (slot + 1) * periodSec * 1000;
  return Math.ceil((nextSlotMs - nowMs) / 1000);
}
