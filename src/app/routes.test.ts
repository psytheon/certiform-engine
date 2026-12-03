import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mockCookieStore = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
};
const mockHeaders = new Headers();
const mockRedirect = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const mockAfter = vi.fn();

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
  headers: vi.fn(async () => mockHeaders),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock("next/server", () => ({
  after: (fn: () => Promise<void> | void) => mockAfter(fn),
}));

vi.mock("@/server/db", () => ({
  getCertificateByCode: vi.fn(),
}));

vi.mock("@/core/certificate/render", () => ({
  renderCertificate: vi.fn(),
}));

vi.mock("@/server/turnstile", () => ({
  verifyTurnstile: vi.fn(),
}));

vi.mock("@/server/pipeline", () => ({
  processSubmissionDeferred: vi.fn(),
  formatDateLine: vi.fn(() => "02.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 1"),
}));

vi.mock("@/server/overrides", () => ({
  getLiveEvent: vi.fn(),
}));

import { GET as getCert } from "@/app/api/cert/[code]/route";
import { GET as getPresentToken } from "@/app/api/present/[event]/token/route";
import { GET as enterGate } from "@/app/e/[event]/enter/route";
import { GET as openPresenter } from "@/app/p/[event]/route";
import { submitForm } from "@/app/e/[event]/actions";
import { getEvent } from "@/app/_lib/events";
import {
  CERT_CODE_REGEX,
  presenterCookieName,
  presenterKey,
  timingSafeSecretEqual,
} from "@/app/_lib/security";
import { renderCertificate } from "@/core/certificate/render";
import {
  MAX_VERBAL_TRIES,
  currentSlot,
  hashVerbalCode,
  makeToken,
  newSession,
  sessionCookieName,
  signSession,
  verifySession,
} from "@/core/gate";
import { getCertificateByCode } from "@/server/db";
import { siteConfig } from "@/site.config";
import { resetEnvCache } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";
import { processSubmissionDeferred } from "@/server/pipeline";
import { verifyTurnstile } from "@/server/turnstile";

const OPEN_TIME_MS = Date.parse("2026-12-02T14:00:00+03:00");
const CLOSED_TIME_MS = Date.parse("2026-12-02T20:00:00+03:00");

const TEST_ENV = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key-secret",
  QR_SECRET: "qr-secret-at-least-16-chars",
  SESSION_SECRET: "session-secret-at-least-16-chars",
  ADMIN_KEY: "admin-key-at-least-16-chars",
  GMAIL_USER: "club@example.com",
  GMAIL_APP_PASSWORD: "app-password-1234",
  PUBLIC_BASE_URL: "https://etkinlik.example.com",
  VERBAL_CODE_HASH_ORNEK_ETKINLIK: hashVerbalCode("ATOLYE26"),
};

function makeNextRequest(
  url: string,
  headersObj?: Record<string, string>,
  cookiesObj: Record<string, string> = {}
): NextRequest {
  const parsedUrl = new URL(url);
  return {
    url,
    nextUrl: parsedUrl,
    headers: new Headers(headersObj),
    cookies: {
      get: (name: string) =>
        name in cookiesObj ? { name, value: cookiesObj[name] } : undefined,
    },
  } as unknown as NextRequest;
}

function buildValidFormData(verbalCode = "ATOLYE26"): FormData {
  const fd = new FormData();
  fd.set("fullName", "Ayşe Yılmaz");
  fd.set("email", "ayse@example.com");
  fd.set("department", "Bilgisayar Mühendisliği");
  fd.set("year", "3. Sınıf");
  fd.set("kvkkConsent", "on");
  fd.set("wantsMembership", "Hayır");
  fd.set("overall", "5");
  fd.set("content", "5");
  fd.set("verbalCode", verbalCode);
  fd.set("cf-turnstile-response", "turnstile-ok");
  return fd;
}

describe("Web routes, security helpers, and submitForm action", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(OPEN_TIME_MS);
    vi.clearAllMocks();
    Object.assign(process.env, TEST_ENV);
    resetEnvCache();
    vi.mocked(getLiveEvent).mockImplementation(async (slug: string) => {
      const event = getEvent(slug);
      if (!event) return undefined;
      return { event, skipTurnstile: false, override: null };
    });
    mockHeaders.set("x-forwarded-for", "203.0.113.10, 10.0.0.1");
    mockHeaders.set("user-agent", "VitestAgent/1.0");
  });

  afterEach(() => {
    vi.useRealTimers();
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("validates secrets in constant time and certificate code format", () => {
    expect(timingSafeSecretEqual("same-secret-1234", "same-secret-1234")).toBe(true);
    expect(timingSafeSecretEqual("same-secret-1234", "diff-secret-1234")).toBe(false);
    expect(timingSafeSecretEqual("", "same-secret-1234")).toBe(false);

    expect(CERT_CODE_REGEX.test("ABCDEFGH23")).toBe(true);
    expect(CERT_CODE_REGEX.test("abc123")).toBe(false);
    expect(CERT_CODE_REGEX.test("ABCDEFGH01")).toBe(false);
  });

  describe("GET /api/present/[event]/token", () => {
    it("rejects unauthorized requests with 401 and no-store", async () => {
      const req = makeNextRequest("https://etkinlik.example.com/api/present/ornek-etkinlik/token", {
        "x-presenter-key": "wrong-key-value-1234",
      });
      const res = await getPresentToken(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });

      expect(res.status).toBe(401);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it("rejects the raw ADMIN_KEY and another event's projector key", async () => {
      for (const key of [TEST_ENV.ADMIN_KEY, presenterKey(TEST_ENV.ADMIN_KEY, "demo")]) {
        const req = makeNextRequest(
          "https://etkinlik.example.com/api/present/ornek-etkinlik/token",
          { "x-presenter-key": key }
        );
        const res = await getPresentToken(req, {
          params: Promise.resolve({ event: "ornek-etkinlik" }),
        });
        expect(res.status).toBe(401);
      }
    });

    it("accepts the per-event projector key from the cookie", async () => {
      const req = makeNextRequest(
        "https://etkinlik.example.com/api/present/ornek-etkinlik/token",
        {},
        {
          [presenterCookieName("ornek-etkinlik")]: presenterKey(
            TEST_ENV.ADMIN_KEY,
            "ornek-etkinlik"
          ),
        }
      );
      const res = await getPresentToken(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });
      expect(res.status).toBe(200);
    });

    it("issues rotating token with no-store for valid projector key", async () => {
      const req = makeNextRequest("https://etkinlik.example.com/api/present/ornek-etkinlik/token", {
        "x-presenter-key": presenterKey(TEST_ENV.ADMIN_KEY, "ornek-etkinlik"),
      });
      const res = await getPresentToken(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const body = (await res.json()) as {
        token: string;
        periodSec: number;
        secondsLeft: number;
        windowState: string;
      };
      expect(body.periodSec).toBe(30);
      expect(body.windowState).toBe("open");
      expect(body.token).toMatch(/^\d+\.[A-Z2-7]{16}$/);
      expect(body.secondsLeft).toBeGreaterThan(0);
    });
  });

  describe("GET /p/[event]", () => {
    it("moves a valid projector key into a cookie and redirects to the clean URL", async () => {
      const key = presenterKey(TEST_ENV.ADMIN_KEY, "ornek-etkinlik");
      const req = makeNextRequest(
        `https://etkinlik.example.com/p/ornek-etkinlik?key=${encodeURIComponent(key)}`
      );
      const res = await openPresenter(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });

      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe("/present/ornek-etkinlik");
      expect(mockCookieStore.set).toHaveBeenCalledWith(
        presenterCookieName("ornek-etkinlik"),
        key,
        expect.objectContaining({ httpOnly: true, path: "/" })
      );
    });

    it("returns 404 and sets no cookie for a wrong or other-event key", async () => {
      for (const key of ["wrong", TEST_ENV.ADMIN_KEY, presenterKey(TEST_ENV.ADMIN_KEY, "demo")]) {
        const req = makeNextRequest(
          `https://etkinlik.example.com/p/ornek-etkinlik?key=${encodeURIComponent(key)}`
        );
        const res = await openPresenter(req, {
          params: Promise.resolve({ event: "ornek-etkinlik" }),
        });
        expect(res.status).toBe(404);
      }
      expect(mockCookieStore.set).not.toHaveBeenCalled();
    });
  });

  describe("GET /e/[event]/enter", () => {
    it("returns 404 for unknown event", async () => {
      const req = makeNextRequest("https://etkinlik.example.com/e/unknown/enter?t=abc");
      const res = await enterGate(req, {
        params: Promise.resolve({ event: "unknown" }),
      });
      expect(res.status).toBe(404);
    });

    it("redirects to /e/[slug]?expired=1 when token is invalid", async () => {
      const req = makeNextRequest("https://etkinlik.example.com/e/ornek-etkinlik/enter?t=bad");
      const res = await enterGate(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });
      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe("/e/ornek-etkinlik?expired=1");
      expect(mockCookieStore.set).not.toHaveBeenCalled();
    });

    it("sets signed HttpOnly session cookie and redirects 303 on valid token", async () => {
      const slot = currentSlot(OPEN_TIME_MS, 30);
      const token = makeToken(TEST_ENV.QR_SECRET, "ornek-etkinlik", slot);
      const req = makeNextRequest(
        `https://etkinlik.example.com/e/ornek-etkinlik/enter?t=${encodeURIComponent(token)}`
      );

      const res = await enterGate(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });

      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe("/e/ornek-etkinlik");
      expect(mockCookieStore.set).toHaveBeenCalledWith(
        sessionCookieName("ornek-etkinlik"),
        expect.any(String),
        expect.objectContaining({
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 15 * 60,
        })
      );
    });

    it("redirects without setting cookie when window is closed", async () => {
      vi.setSystemTime(CLOSED_TIME_MS);
      const req = makeNextRequest("https://etkinlik.example.com/e/ornek-etkinlik/enter?t=anything");
      const res = await enterGate(req, {
        params: Promise.resolve({ event: "ornek-etkinlik" }),
      });
      expect(res.status).toBe(303);
      expect(res.headers.get("Location")).toBe("/e/ornek-etkinlik");
      expect(mockCookieStore.set).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/cert/[code]", () => {
    it("returns 400 on malformed certificate code", async () => {
      const req = makeNextRequest("https://etkinlik.example.com/api/cert/invalid!");
      const res = await getCert(req, {
        params: Promise.resolve({ code: "invalid!" }),
      });
      expect(res.status).toBe(400);
    });

    it("renders PDF attachment with private cache header when certificate exists", async () => {
      vi.mocked(getCertificateByCode).mockResolvedValue({
        code: "ABCDEFGH23",
        submission_id: "sub-1",
        event_slug: "ornek-etkinlik",
        full_name: "Ayşe Yılmaz",
        issued_at: "2026-12-02T14:05:00Z",
        email_status: "sent",
        email_error: null,
        email_sent_at: "2026-12-02T14:05:05Z",
      });
      vi.mocked(renderCertificate).mockResolvedValue(new Uint8Array([0x25, 0x50, 0x44, 0x46]));

      const req = makeNextRequest("https://etkinlik.example.com/api/cert/ABCDEFGH23");
      const res = await getCert(req, {
        params: Promise.resolve({ code: "ABCDEFGH23" }),
      });

      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      expect(res.headers.get("Content-Disposition")).toBe(
        `attachment; filename="${siteConfig.certificateFilePrefix}-ABCDEFGH23.pdf"`
      );
      expect(res.headers.get("Cache-Control")).toBe("private, max-age=3600");
    });
  });

  describe("submitForm Server Action", () => {
    it("rejects when session cookie is missing", async () => {
      mockCookieStore.get.mockReturnValue(undefined);
      const res = await submitForm("ornek-etkinlik", { ok: false }, buildValidFormData());

      expect(res.ok).toBe(false);
      expect(res.message).toBe("Oturum süren doldu, QR'ı tekrar okut.");
    });

    it("increments codeTries on wrong verbal code and enforces MAX_VERBAL_TRIES", async () => {
      // This test exercises the verbal-code gate regardless of the live event's setting.
      vi.mocked(getLiveEvent).mockImplementation(async (slug: string) => {
        const event = getEvent(slug);
        if (!event) return undefined;
        return {
          event: { ...event, gate: { ...event.gate, verbalCode: { enabled: true } } },
          skipTurnstile: false,
          override: null,
        };
      });
      const session = newSession("ornek-etkinlik", OPEN_TIME_MS, 15);
      const signed = signSession(TEST_ENV.SESSION_SECRET, session);
      mockCookieStore.get.mockReturnValue({ value: signed });
      vi.mocked(verifyTurnstile).mockResolvedValue(true);

      const res = await submitForm(
        "ornek-etkinlik",
        { ok: false },
        buildValidFormData("WRONG")
      );

      expect(res.ok).toBe(false);
      expect(res.errors?.verbalCode).toBeTruthy();
      expect(mockCookieStore.set).toHaveBeenCalledTimes(1);

      const newCookieValue = mockCookieStore.set.mock.calls[0]?.[1] as string;
      const verified = verifySession(
        TEST_ENV.SESSION_SECRET,
        newCookieValue,
        "ornek-etkinlik",
        OPEN_TIME_MS
      );
      expect(verified?.codeTries).toBe(1);

      // Exhausted tries
      const maxedSession = { ...session, codeTries: MAX_VERBAL_TRIES };
      mockCookieStore.get.mockReturnValue({
        value: signSession(TEST_ENV.SESSION_SECRET, maxedSession),
      });
      const maxedRes = await submitForm(
        "ornek-etkinlik",
        { ok: false },
        buildValidFormData("ATOLYE26")
      );
      expect(maxedRes.ok).toBe(false);
      expect(maxedRes.errors?.verbalCode).toContain("Çok fazla");
    });

    it("runs after(deferred) and redirects to done?c=CODE on success", async () => {
      const session = newSession("ornek-etkinlik", OPEN_TIME_MS, 15);
      mockCookieStore.get.mockReturnValue({
        value: signSession(TEST_ENV.SESSION_SECRET, session),
      });
      vi.mocked(verifyTurnstile).mockResolvedValue(true);
      const deferredFn = vi.fn(async () => {});
      vi.mocked(processSubmissionDeferred).mockResolvedValue({
        result: {
          ok: true,
          submissionId: "sub-1",
          certificateCode: "ABCDEFGH23",
          duplicate: false,
        },
        deferred: deferredFn,
      });

      await expect(
        submitForm("ornek-etkinlik", { ok: false }, buildValidFormData())
      ).rejects.toThrow("NEXT_REDIRECT:/e/ornek-etkinlik/done?c=ABCDEFGH23");

      expect(verifyTurnstile).toHaveBeenCalledWith("turnstile-ok", "203.0.113.10");
      expect(mockAfter).toHaveBeenCalledWith(deferredFn);
      expect(mockCookieStore.delete).toHaveBeenCalledWith({ name: "cf_s_ornek-etkinlik", path: "/" });
    });

    it("never exposes existing certificate code on duplicate submission", async () => {
      const session = newSession("ornek-etkinlik", OPEN_TIME_MS, 15);
      mockCookieStore.get.mockReturnValue({
        value: signSession(TEST_ENV.SESSION_SECRET, session),
      });
      vi.mocked(verifyTurnstile).mockResolvedValue(true);
      vi.mocked(processSubmissionDeferred).mockResolvedValue({
        result: {
          ok: true,
          submissionId: "sub-existing",
          certificateCode: "SECRET9999",
          duplicate: true,
        },
        deferred: async () => {},
      });

      await expect(
        submitForm("ornek-etkinlik", { ok: false }, buildValidFormData())
      ).rejects.toThrow("NEXT_REDIRECT:/e/ornek-etkinlik/done?d=1");

      expect(mockRedirect).not.toHaveBeenCalledWith(
        expect.stringContaining("SECRET9999")
      );
    });

    it("allows submission without session cookie, verbal code, or Turnstile when emergency overrides disable them", async () => {
      const baseEvent = getEvent("ornek-etkinlik")!;
      vi.mocked(getLiveEvent).mockResolvedValue({
        event: {
          ...baseEvent,
          gate: {
            rotatingQr: undefined,
            verbalCode: undefined,
          },
        },
        skipTurnstile: true,
        override: {
          windowMode: "auto",
          disableQr: true,
          disableVerbalCode: true,
          disableTurnstile: true,
          closesAt: null,
          note: "emergency",
        },
      });
      mockCookieStore.get.mockReturnValue(undefined);
      const deferredFn = vi.fn(async () => {});
      vi.mocked(processSubmissionDeferred).mockResolvedValue({
        result: {
          ok: true,
          submissionId: "sub-override",
          certificateCode: "OVERRIDE23",
          duplicate: false,
        },
        deferred: deferredFn,
      });

      const fd = buildValidFormData("");
      fd.delete("verbalCode");
      fd.delete("cf-turnstile-response");

      await expect(
        submitForm("ornek-etkinlik", { ok: false }, fd)
      ).rejects.toThrow("NEXT_REDIRECT:/e/ornek-etkinlik/done?c=OVERRIDE23");

      expect(verifyTurnstile).not.toHaveBeenCalled();
      expect(mockCookieStore.delete).not.toHaveBeenCalled();
      expect(mockAfter).toHaveBeenCalledWith(deferredFn);
    });
  });
});
