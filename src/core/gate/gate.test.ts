import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { defineEvent, type EventConfig } from "@/core/config/schema";
import {
  MAX_VERBAL_TRIES,
  checkVerbalCode,
  currentSlot,
  hashVerbalCode,
  makeToken,
  newSession,
  secondsUntilNextSlot,
  sessionCookieName,
  signSession,
  verbalEnvKey,
  verifySession,
  verifyToken,
  windowState,
  type SessionPayload,
} from "./index";

const TEST_SECRET = "super-secret-qr-key-for-tests-123456";
const OTHER_SECRET = "different-secret-qr-key-for-tests-999";
const TEST_SLUG = "ai-101";

function makeTestEvent(opensAt: string, closesAt: string): EventConfig {
  return defineEvent({
    slug: TEST_SLUG,
    title: "Yapay Zeka Atölyesi",
    date: "2026-05-15",
    window: {
      opensAt,
      closesAt,
    },
    sections: [
      {
        id: "main",
        title: "Katılımcı Bilgileri",
        fields: [
          { id: "fullName", type: "text", label: "Ad Soyad", required: true },
          { id: "email", type: "email", label: "E-posta", required: true },
        ],
      },
    ],
  });
}

describe("rotating QR token", () => {
  const periodSec = 30;
  const baseNowMs = 1_700_000_010_000; // 10s into its 30s slot

  it("computes currentSlot and secondsUntilNextSlot accurately", () => {
    expect(currentSlot(0, 30)).toBe(0);
    expect(currentSlot(29_999, 30)).toBe(0);
    expect(currentSlot(30_000, 30)).toBe(1);
    expect(currentSlot(90_500, 30)).toBe(3);

    expect(secondsUntilNextSlot(0, 30)).toBe(30);
    expect(secondsUntilNextSlot(1_000, 30)).toBe(29);
    expect(secondsUntilNextSlot(29_001, 30)).toBe(1);
    expect(secondsUntilNextSlot(29_999, 30)).toBe(1);
    expect(secondsUntilNextSlot(30_000, 30)).toBe(30);
  });

  it("produces tokens formatted as <slot>.<16 uppercase RFC4648 base32 chars>", () => {
    const slot = currentSlot(baseNowMs, periodSec);
    const token = makeToken(TEST_SECRET, TEST_SLUG, slot);
    const [slotPart, macPart] = token.split(".");
    expect(slotPart).toBe(String(slot));
    expect(macPart).toMatch(/^[A-Z2-7]{16}$/);
  });

  it("accepts a token from the current slot and previous slot", () => {
    const slot = currentSlot(baseNowMs, periodSec);
    const currentToken = makeToken(TEST_SECRET, TEST_SLUG, slot);
    const previousToken = makeToken(TEST_SECRET, TEST_SLUG, slot - 1);

    expect(
      verifyToken(TEST_SECRET, TEST_SLUG, currentToken, baseNowMs, periodSec)
    ).toBe(true);
    expect(
      verifyToken(TEST_SECRET, TEST_SLUG, previousToken, baseNowMs, periodSec)
    ).toBe(true);
  });

  it("rejects a token from 2 slots ago by default, and respects custom acceptPrevious", () => {
    const slot = currentSlot(baseNowMs, periodSec);
    const twoSlotsAgo = makeToken(TEST_SECRET, TEST_SLUG, slot - 2);

    expect(
      verifyToken(TEST_SECRET, TEST_SLUG, twoSlotsAgo, baseNowMs, periodSec)
    ).toBe(false);
    expect(
      verifyToken(TEST_SECRET, TEST_SLUG, twoSlotsAgo, baseNowMs, periodSec, 2)
    ).toBe(true);

    const prevToken = makeToken(TEST_SECRET, TEST_SLUG, slot - 1);
    expect(
      verifyToken(TEST_SECRET, TEST_SLUG, prevToken, baseNowMs, periodSec, 0)
    ).toBe(false);
  });

  it("rejects a future slot token", () => {
    const slot = currentSlot(baseNowMs, periodSec);
    const futureToken = makeToken(TEST_SECRET, TEST_SLUG, slot + 1);

    expect(
      verifyToken(TEST_SECRET, TEST_SLUG, futureToken, baseNowMs, periodSec)
    ).toBe(false);
  });

  it("rejects wrong slug and wrong secret", () => {
    const slot = currentSlot(baseNowMs, periodSec);
    const token = makeToken(TEST_SECRET, TEST_SLUG, slot);

    expect(
      verifyToken(TEST_SECRET, "other-event", token, baseNowMs, periodSec)
    ).toBe(false);
    expect(
      verifyToken(OTHER_SECRET, TEST_SLUG, token, baseNowMs, periodSec)
    ).toBe(false);
  });

  it("rejects malformed token strings without throwing", () => {
    const malformed = [
      "",
      "abc",
      "1.",
      ".X",
      "999999999999999999999.AAAA",
      "1.AAAAAAAAAAAAAAAA.EXTRA",
      "-1.AAAAAAAAAAAAAAAA",
      "01.AAAAAAAAAAAAAAAA",
      "1.short",
      "1.aaaaaaaaaaaaaaaa",
      " 1.AAAAAAAAAAAAAAAA",
      "1.AAAAAAAAAAAAAAAA ",
    ];

    for (const candidate of malformed) {
      expect(() =>
        verifyToken(TEST_SECRET, TEST_SLUG, candidate, baseNowMs, periodSec)
      ).not.toThrow();
      expect(
        verifyToken(TEST_SECRET, TEST_SLUG, candidate, baseNowMs, periodSec)
      ).toBe(false);
    }
  });
});

describe("signed stateless session", () => {
  const nowMs = 1_700_000_000_000;

  it("builds cookie name with cf_s_ prefix", () => {
    expect(sessionCookieName("ai-2026")).toBe("cf_s_ai-2026");
  });

  it("creates and roundtrips a valid session", () => {
    const session = newSession(TEST_SLUG, nowMs, 15);
    expect(session.v).toBe(1);
    expect(session.slug).toBe(TEST_SLUG);
    expect(session.exp).toBe(nowMs + 15 * 60 * 1000);
    expect(session.codeOk).toBe(false);
    expect(session.codeTries).toBe(0);
    expect(Buffer.from(session.nonce, "base64url").length).toBe(16);

    const other = newSession(TEST_SLUG, nowMs, 15);
    expect(other.nonce).not.toBe(session.nonce);

    const cookieValue = signSession(TEST_SECRET, session);
    const verified = verifySession(TEST_SECRET, cookieValue, TEST_SLUG, nowMs);
    expect(verified).toEqual(session);

    const updated: SessionPayload = {
      ...session,
      codeOk: true,
      codeTries: 2,
    };
    const updatedCookie = signSession(TEST_SECRET, updated);
    expect(
      verifySession(TEST_SECRET, updatedCookie, TEST_SLUG, nowMs + 1000)
    ).toEqual(updated);
  });

  it("rejects tampered payload", () => {
    const session = newSession(TEST_SLUG, nowMs, 15);
    const signed = signSession(TEST_SECRET, session);
    const [, mac] = signed.split(".");

    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...session, codeOk: true }),
      "utf8"
    ).toString("base64url");

    expect(
      verifySession(
        TEST_SECRET,
        `${tamperedPayload}.${mac}`,
        TEST_SLUG,
        nowMs
      )
    ).toBeNull();
  });

  it("rejects tampered mac and wrong secret", () => {
    const session = newSession(TEST_SLUG, nowMs, 15);
    const signed = signSession(TEST_SECRET, session);
    const [payloadPart, macPart] = signed.split(".");
    const flippedLast = macPart.endsWith("A") ? "B" : "A";
    const tamperedMac = `${macPart.slice(0, -1)}${flippedLast}`;

    expect(
      verifySession(
        TEST_SECRET,
        `${payloadPart}.${tamperedMac}`,
        TEST_SLUG,
        nowMs
      )
    ).toBeNull();
    expect(
      verifySession(OTHER_SECRET, signed, TEST_SLUG, nowMs)
    ).toBeNull();
  });

  it("rejects expired sessions including exact expiry timestamp", () => {
    const session = newSession(TEST_SLUG, nowMs, 15);
    const signed = signSession(TEST_SECRET, session);

    expect(
      verifySession(TEST_SECRET, signed, TEST_SLUG, session.exp - 1)
    ).toEqual(session);
    expect(
      verifySession(TEST_SECRET, signed, TEST_SLUG, session.exp)
    ).toBeNull();
    expect(
      verifySession(TEST_SECRET, signed, TEST_SLUG, session.exp + 1000)
    ).toBeNull();
  });

  it("rejects slug mismatch", () => {
    const session = newSession(TEST_SLUG, nowMs, 15);
    const signed = signSession(TEST_SECRET, session);

    expect(
      verifySession(TEST_SECRET, signed, "another-event", nowMs)
    ).toBeNull();
  });

  it("never throws on garbage input or invalid signed structures", () => {
    const signArbitrary = (raw: string): string => {
      const encoded = Buffer.from(raw, "utf8").toString("base64url");
      const mac = createHmac("sha256", TEST_SECRET)
        .update(`sess|${encoded}`, "utf8")
        .digest("base64url");
      return `${encoded}.${mac}`;
    };

    const garbage = [
      "",
      ".",
      "no-dot-here",
      "a.b.c",
      ".onlymac",
      "onlypayload.",
      "!!!.$$$",
      signArbitrary("not-json"),
      signArbitrary(JSON.stringify({ v: 2, slug: TEST_SLUG, exp: nowMs + 10000, nonce: "abc", codeOk: false, codeTries: 0 })),
      signArbitrary(JSON.stringify({ v: 1, slug: TEST_SLUG, exp: nowMs + 10000, nonce: "abc", codeOk: "yes", codeTries: 0 })),
      signArbitrary(JSON.stringify({ v: 1, slug: TEST_SLUG, exp: nowMs + 10000, nonce: "abc", codeOk: false, codeTries: -1 })),
      signArbitrary("null"),
      signArbitrary("[]"),
    ];

    for (const candidate of garbage) {
      expect(() =>
        verifySession(TEST_SECRET, candidate, TEST_SLUG, nowMs)
      ).not.toThrow();
      expect(
        verifySession(TEST_SECRET, candidate, TEST_SLUG, nowMs)
      ).toBeNull();
    }
  });
});

describe("verbal event code", () => {
  it("exposes MAX_VERBAL_TRIES and formats verbalEnvKey", () => {
    expect(MAX_VERBAL_TRIES).toBe(5);
    expect(verbalEnvKey("ai-summit-2026")).toBe(
      "VERBAL_CODE_HASH_AI_SUMMIT_2026"
    );
    expect(verbalEnvKey("workshop")).toBe("VERBAL_CODE_HASH_WORKSHOP");
  });

  it("matches case-insensitively and whitespace-insensitively using plain uppercasing after NFKC", () => {
    const expectedHash = hashVerbalCode("Atolye2026");
    expect(expectedHash).toMatch(/^[0-9a-f]{64}$/);

    expect(checkVerbalCode("Atolye2026", expectedHash)).toBe(true);
    expect(checkVerbalCode("  atolye2026 \t\n", expectedHash)).toBe(true);
    expect(checkVerbalCode("ATOLYE2026", expectedHash)).toBe(true);
    expect(checkVerbalCode("Atolye2026", expectedHash.toUpperCase())).toBe(
      true
    );

    // Locale-independent uppercasing: ASCII 'i' -> 'I' (not Turkish 'İ')
    const iHash = hashVerbalCode("bilim");
    expect(checkVerbalCode("BILIM", iHash)).toBe(true);
    expect(checkVerbalCode("BİLİM", iHash)).toBe(false);

    // NFKC compatibility equivalence (fullwidth characters)
    expect(checkVerbalCode("\uff21\uff34\uff2f\uff2c\uff39\uff25\uff12\uff10\uff12\uff16", expectedHash)).toBe(
      true
    );
  });

  it("rejects wrong codes and invalid hashes without throwing", () => {
    const expectedHash = hashVerbalCode("ATOLYE2026");

    expect(checkVerbalCode("ATOLYE2025", expectedHash)).toBe(false);
    expect(checkVerbalCode("", expectedHash)).toBe(false);
    expect(checkVerbalCode("ATOLYE2026", "")).toBe(false);
    expect(checkVerbalCode("ATOLYE2026", "not-a-valid-hex-hash")).toBe(false);
    expect(checkVerbalCode("ATOLYE2026", "a".repeat(63))).toBe(false);
  });
});

describe("event submission window", () => {
  it("classifies before, open, and after boundaries accurately", () => {
    const opensAt = "2026-05-15T14:00:00+03:00";
    const closesAt = "2026-05-15T16:30:00+03:00";
    const event = makeTestEvent(opensAt, closesAt);

    const opensMs = Date.parse(opensAt);
    const closesMs = Date.parse(closesAt);

    expect(windowState(event, opensMs - 60_000)).toBe("before");
    expect(windowState(event, opensMs - 1)).toBe("before");
    expect(windowState(event, opensMs)).toBe("open");
    expect(windowState(event, opensMs + 60_000)).toBe("open");
    expect(windowState(event, closesMs - 1)).toBe("open");
    expect(windowState(event, closesMs)).toBe("after");
    expect(windowState(event, closesMs + 60_000)).toBe("after");
  });

  it("handles UTC comparison against timezone-offset windows", () => {
    // 14:00+03:00 === 11:00Z, 16:00+03:00 === 13:00Z
    const event = makeTestEvent(
      "2026-05-15T14:00:00+03:00",
      "2026-05-15T16:00:00+03:00"
    );

    expect(windowState(event, Date.parse("2026-05-15T10:59:59Z"))).toBe(
      "before"
    );
    expect(windowState(event, Date.parse("2026-05-15T11:00:00Z"))).toBe("open");
    expect(windowState(event, Date.parse("2026-05-15T13:00:00Z"))).toBe(
      "after"
    );
  });
});
