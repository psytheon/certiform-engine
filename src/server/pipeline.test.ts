import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineEvent, type EventConfig } from "@/core/config/schema";

vi.mock("./db", () => ({
  findSubmission: vi.fn(),
  insertSubmission: vi.fn(),
  insertCertificate: vi.fn(),
  getCertificateBySubmission: vi.fn(),
  setEmailStatus: vi.fn(),
  upsertMember: vi.fn(),
}));

vi.mock("./mail", () => ({
  sendCertificateEmail: vi.fn(),
  sendThanksEmail: vi.fn(),
}));

vi.mock("@/core/certificate/render", () => ({
  renderCertificate: vi.fn(),
}));

import { renderCertificate } from "@/core/certificate/render";
import {
  CERT_CODE_ALPHABET,
  CERT_CODE_LENGTH,
  ipHash,
  newCertificateCode,
} from "./codes";
import {
  findSubmission,
  getCertificateBySubmission,
  insertCertificate,
  insertSubmission,
  setEmailStatus,
  upsertMember,
} from "./db";
import { sendCertificateEmail, sendThanksEmail } from "./mail";
import {
  formatDateLine,
  processSubmission,
  processSubmissionDeferred,
} from "./pipeline";
import { getEnv, getVerbalHash } from "./env";

const baseEvent: EventConfig = defineEvent({
  slug: "ornek-etkinlik",
  title: "Yapay Zekaya Giriş Atölyesi",
  series: {
    name: "Yapay Zeka Atölyeleri",
    index: 1,
  },
  date: "2026-12-02",
  window: {
    opensAt: "2026-12-02T12:30:00+03:00",
    closesAt: "2026-12-02T18:00:00+03:00",
  },
  sections: [
    {
      id: "attendance",
      title: "Katılım Bilgileri",
      fields: [
        { id: "fullName", type: "text", label: "Ad Soyad", required: true },
        { id: "email", type: "email", label: "E-posta", required: true },
        { id: "department", type: "text", label: "Bölüm", required: true },
        {
          id: "year",
          type: "select",
          label: "Sınıf",
          options: ["1. Sınıf", "2. Sınıf", "3. Sınıf", "4. Sınıf"],
          required: true,
        },
        {
          id: "wantsMembership",
          type: "boolean",
          label: "Kulübe üye olmak ister misin?",
          required: true,
        },
        { id: "studentNo", type: "text", label: "Öğrenci No" },
        { id: "phone", type: "text", label: "Telefon" },
        {
          id: "units",
          type: "multiselect",
          label: "Birimler",
          options: ["ArGe", "Eğitim", "Tasarım"],
        },
      ],
    },
  ],
  actions: [
    { type: "certificate", template: "default" },
    { type: "email", template: "certificate" },
    { type: "membership" },
  ],
});

const mockedFindSubmission = vi.mocked(findSubmission);
const mockedInsertSubmission = vi.mocked(insertSubmission);
const mockedInsertCertificate = vi.mocked(insertCertificate);
const mockedGetCertBySubmission = vi.mocked(getCertificateBySubmission);
const mockedSetEmailStatus = vi.mocked(setEmailStatus);
const mockedUpsertMember = vi.mocked(upsertMember);
const mockedSendCertEmail = vi.mocked(sendCertificateEmail);
const mockedSendThanksEmail = vi.mocked(sendThanksEmail);
const mockedRenderCertificate = vi.mocked(renderCertificate);

const ORIGINAL_BASE_URL = process.env.PUBLIC_BASE_URL;
const ORIGINAL_SESSION_SECRET = process.env.SESSION_SECRET;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.PUBLIC_BASE_URL = "https://certiform.example.org";
  process.env.SESSION_SECRET = "test-session-secret-at-least-16-chars";
});

afterEach(() => {
  if (ORIGINAL_BASE_URL === undefined) {
    delete process.env.PUBLIC_BASE_URL;
  } else {
    process.env.PUBLIC_BASE_URL = ORIGINAL_BASE_URL;
  }
  if (ORIGINAL_SESSION_SECRET === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = ORIGINAL_SESSION_SECRET;
  }
});

describe("processSubmission", () => {
  it("creates certificate, sends email, and upserts member when wantsMembership is true", async () => {
    const fakePdf = new Uint8Array([37, 80, 68, 70]);
    mockedFindSubmission.mockResolvedValueOnce(null);
    mockedInsertSubmission.mockResolvedValueOnce({ id: "sub-123" });
    mockedInsertCertificate.mockImplementationOnce(async (input) => ({
      code: input.code,
      submission_id: input.submissionId,
      event_slug: input.slug,
      full_name: input.fullName,
      issued_at: "2026-12-02T13:00:00.000Z",
      email_status: "pending",
      email_error: null,
      email_sent_at: null,
    }));
    mockedRenderCertificate.mockResolvedValueOnce(fakePdf);
    mockedSendCertEmail.mockResolvedValueOnce(undefined);
    mockedSetEmailStatus.mockResolvedValueOnce(undefined);
    mockedUpsertMember.mockResolvedValueOnce(undefined);

    const answers = {
      fullName: "Ayşe Yılmaz",
      email: "Ayse.Yilmaz@Example.com",
      department: "Yazılım Mühendisliği",
      year: "3. Sınıf",
      wantsMembership: true,
      studentNo: "230541001",
      phone: "05551234567",
      units: ["ArGe", "Eğitim"],
    };

    const result = await processSubmission(baseEvent, answers, {
      ip: "203.0.113.10",
      userAgent: "Vitest/1.0",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok result");

    expect(result.submissionId).toBe("sub-123");
    expect(result.duplicate).toBe(false);
    expect(result.certificateCode).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);

    const code = result.certificateCode as string;

    expect(mockedInsertSubmission).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: "ornek-etkinlik",
        email: "ayse.yilmaz@example.com",
        fullName: "Ayşe Yılmaz",
        userAgent: "Vitest/1.0",
      })
    );
    expect(mockedInsertCertificate).toHaveBeenCalledWith({
      code,
      submissionId: "sub-123",
      slug: "ornek-etkinlik",
      fullName: "Ayşe Yılmaz",
    });
    expect(mockedRenderCertificate).toHaveBeenCalledWith("default", {
      fullName: "Ayşe Yılmaz",
      eventTitle: baseEvent.title,
      dateLine: "02.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 1",
      code,
      verifyUrl: `https://certiform.example.org/v/${code}`,
    });
    expect(mockedSendCertEmail).toHaveBeenCalledWith({
      to: "ayse.yilmaz@example.com",
      fullName: "Ayşe Yılmaz",
      event: baseEvent,
      code,
      verifyUrl: `https://certiform.example.org/v/${code}`,
      pdf: fakePdf,
    });
    expect(mockedSetEmailStatus).toHaveBeenCalledWith(code, "sent");
    expect(mockedUpsertMember).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "ayse.yilmaz@example.com",
        fullName: "Ayşe Yılmaz",
        studentNo: "230541001",
        phone: "05551234567",
        units: ["ArGe", "Eğitim"],
        department: "Yazılım Mühendisliği",
        year: "3. Sınıf",
        sourceEvent: "ornek-etkinlik",
      })
    );
  });

  it("does not upsert member when wantsMembership is false", async () => {
    mockedFindSubmission.mockResolvedValueOnce(null);
    mockedInsertSubmission.mockResolvedValueOnce({ id: "sub-456" });
    mockedInsertCertificate.mockImplementationOnce(async (input) => ({
      code: input.code,
      submission_id: input.submissionId,
      event_slug: input.slug,
      full_name: input.fullName,
      issued_at: "2026-12-02T13:00:00.000Z",
      email_status: "pending",
      email_error: null,
      email_sent_at: null,
    }));
    mockedRenderCertificate.mockResolvedValueOnce(new Uint8Array([1, 2, 3]));
    mockedSendCertEmail.mockResolvedValueOnce(undefined);
    mockedSetEmailStatus.mockResolvedValueOnce(undefined);

    const result = await processSubmission(
      baseEvent,
      {
        fullName: "Mehmet Demir",
        email: "mehmet@example.com",
        wantsMembership: false,
      },
      {}
    );

    expect(result.ok).toBe(true);
    expect(mockedUpsertMember).not.toHaveBeenCalled();
  });

  it("returns existing certificate code with duplicate=true and does not resend email", async () => {
    mockedFindSubmission.mockResolvedValueOnce({
      id: "sub-existing",
      full_name: "Ayşe Yılmaz",
      created_at: "2026-12-02T12:45:00.000Z",
    });
    mockedGetCertBySubmission.mockResolvedValueOnce({
      code: "ABCDEFGH23",
      submission_id: "sub-existing",
      event_slug: "ornek-etkinlik",
      full_name: "Ayşe Yılmaz",
      issued_at: "2026-12-02T12:45:01.000Z",
      email_status: "sent",
      email_error: null,
      email_sent_at: "2026-12-02T12:45:03.000Z",
    });

    const result = await processSubmission(
      baseEvent,
      {
        fullName: "Ayşe Yılmaz",
        email: "ayse@example.com",
        wantsMembership: true,
      },
      {}
    );

    expect(result).toEqual({
      ok: true,
      submissionId: "sub-existing",
      certificateCode: "ABCDEFGH23",
      duplicate: true,
    });
    expect(mockedInsertSubmission).not.toHaveBeenCalled();
    expect(mockedInsertCertificate).not.toHaveBeenCalled();
    expect(mockedRenderCertificate).not.toHaveBeenCalled();
    expect(mockedSendCertEmail).not.toHaveBeenCalled();
    expect(mockedSendThanksEmail).not.toHaveBeenCalled();
    expect(mockedUpsertMember).not.toHaveBeenCalled();
  });

  it("handles concurrent insert race (conflict) as duplicate without sending email", async () => {
    mockedFindSubmission
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "sub-raced",
        full_name: "Ali Kaya",
        created_at: "2026-12-02T12:46:00.000Z",
      });
    mockedInsertSubmission.mockResolvedValueOnce({ conflict: true });
    mockedGetCertBySubmission.mockResolvedValueOnce({
      code: "ZXCVBNM456",
      submission_id: "sub-raced",
      event_slug: "ornek-etkinlik",
      full_name: "Ali Kaya",
      issued_at: "2026-12-02T12:46:01.000Z",
      email_status: "sent",
      email_error: null,
      email_sent_at: "2026-12-02T12:46:02.000Z",
    });

    const result = await processSubmission(
      baseEvent,
      { fullName: "Ali Kaya", email: "ali@example.com" },
      {}
    );

    expect(result).toEqual({
      ok: true,
      submissionId: "sub-raced",
      certificateCode: "ZXCVBNM456",
      duplicate: true,
    });
    expect(mockedSendCertEmail).not.toHaveBeenCalled();
  });

  it("marks email_status failed on email error while still returning ok=true", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    mockedFindSubmission.mockResolvedValueOnce(null);
    mockedInsertSubmission.mockResolvedValueOnce({ id: "sub-789" });
    mockedInsertCertificate.mockImplementationOnce(async (input) => ({
      code: input.code,
      submission_id: input.submissionId,
      event_slug: input.slug,
      full_name: input.fullName,
      issued_at: "2026-12-02T13:00:00.000Z",
      email_status: "pending",
      email_error: null,
      email_sent_at: null,
    }));
    mockedRenderCertificate.mockResolvedValueOnce(new Uint8Array([37, 80]));
    mockedSendCertEmail.mockRejectedValueOnce(new Error("SMTP 421 rate limit"));
    mockedSetEmailStatus.mockResolvedValueOnce(undefined);

    const result = await processSubmission(
      baseEvent,
      {
        fullName: "Zeynep Ak",
        email: "zeynep@example.com",
        wantsMembership: false,
      },
      {}
    );

    consoleErrorSpy.mockRestore();

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok result");

    expect(result.submissionId).toBe("sub-789");
    expect(result.duplicate).toBe(false);
    expect(result.certificateCode).toBeDefined();
    expect(mockedSetEmailStatus).toHaveBeenCalledWith(
      result.certificateCode,
      "failed",
      "SMTP 421 rate limit"
    );
  });

  it("retries certificate code generation on PK collision (23505)", async () => {
    mockedFindSubmission.mockResolvedValueOnce(null);
    mockedInsertSubmission.mockResolvedValueOnce({ id: "sub-retry" });
    const collisionError = Object.assign(
      new Error("duplicate key value violates unique constraint certificates_pkey"),
      { code: "23505" }
    );
    mockedInsertCertificate
      .mockRejectedValueOnce(collisionError)
      .mockRejectedValueOnce(collisionError)
      .mockImplementationOnce(async (input) => ({
        code: input.code,
        submission_id: input.submissionId,
        event_slug: input.slug,
        full_name: input.fullName,
        issued_at: "2026-12-02T13:00:00.000Z",
        email_status: "pending",
        email_error: null,
        email_sent_at: null,
      }));
    mockedRenderCertificate.mockResolvedValueOnce(new Uint8Array([1]));
    mockedSendCertEmail.mockResolvedValueOnce(undefined);
    mockedSetEmailStatus.mockResolvedValueOnce(undefined);

    const result = await processSubmission(
      baseEvent,
      { fullName: "Can Öz", email: "can@example.com" },
      {}
    );

    expect(result.ok).toBe(true);
    expect(mockedInsertCertificate).toHaveBeenCalledTimes(3);
  });

  it("sends thanks email when event has no certificate action", async () => {
    const thanksOnlyEvent: EventConfig = defineEvent({
      ...baseEvent,
      slug: "ornek-soylesi",
      actions: [{ type: "email", template: "thanks" }],
    });

    mockedFindSubmission.mockResolvedValueOnce(null);
    mockedInsertSubmission.mockResolvedValueOnce({ id: "sub-thanks" });
    mockedSendThanksEmail.mockResolvedValueOnce(undefined);

    const result = await processSubmission(
      thanksOnlyEvent,
      { fullName: "Deniz Eren", email: "deniz@example.com" },
      {}
    );

    expect(result).toEqual({
      ok: true,
      submissionId: "sub-thanks",
      certificateCode: undefined,
      duplicate: false,
    });
    expect(mockedSendThanksEmail).toHaveBeenCalledWith({
      to: "deniz@example.com",
      fullName: "Deniz Eren",
      event: thanksOnlyEvent,
    });
    expect(mockedSendCertEmail).not.toHaveBeenCalled();
  });

  it("processSubmissionDeferred runs DB writes immediately and delays email until deferred() is awaited", async () => {
    mockedFindSubmission.mockResolvedValueOnce(null);
    mockedInsertSubmission.mockResolvedValueOnce({ id: "sub-def" });
    mockedInsertCertificate.mockImplementationOnce(async (input) => ({
      code: input.code,
      submission_id: input.submissionId,
      event_slug: input.slug,
      full_name: input.fullName,
      issued_at: "2026-12-02T13:00:00.000Z",
      email_status: "pending",
      email_error: null,
      email_sent_at: null,
    }));
    mockedRenderCertificate.mockResolvedValueOnce(new Uint8Array([9, 9]));
    mockedSendCertEmail.mockResolvedValueOnce(undefined);
    mockedSetEmailStatus.mockResolvedValueOnce(undefined);

    const { result, deferred } = await processSubmissionDeferred(
      baseEvent,
      { fullName: "Ece Nur", email: "ece@example.com" },
      {}
    );

    expect(result.ok).toBe(true);
    expect(mockedInsertCertificate).toHaveBeenCalledTimes(1);
    expect(mockedRenderCertificate).not.toHaveBeenCalled();
    expect(mockedSendCertEmail).not.toHaveBeenCalled();

    await deferred();

    expect(mockedRenderCertificate).toHaveBeenCalledTimes(1);
    expect(mockedSendCertEmail).toHaveBeenCalledTimes(1);
    expect(mockedSetEmailStatus).toHaveBeenCalledTimes(1);
  });
});

describe("formatDateLine", () => {
  it("formats dd.mm.yyyy with series when series is defined", () => {
    expect(formatDateLine(baseEvent)).toBe(
      "02.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 1"
    );
  });

  it("formats dd.mm.yyyy without series when series is omitted", () => {
    expect(formatDateLine({ date: "2026-12-02", series: undefined })).toBe(
      "02.12.2026"
    );
  });
});

describe("codes", () => {
  it("generates 10-character codes strictly from the allowed alphabet", () => {
    const allowed = new Set(CERT_CODE_ALPHABET.split(""));
    expect(CERT_CODE_ALPHABET).toBe("ABCDEFGHJKLMNPQRSTUVWXYZ23456789");
    expect(CERT_CODE_LENGTH).toBe(10);

    // Ensure ambiguous characters are excluded
    for (const forbidden of ["I", "O", "0", "1"]) {
      expect(allowed.has(forbidden)).toBe(false);
    }

    const generated = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const code = newCertificateCode();
      expect(code).toHaveLength(10);
      for (const ch of code) {
        expect(allowed.has(ch)).toBe(true);
      }
      generated.add(code);
    }
    expect(generated.size).toBe(200);
  });

  it("hashes IP addresses deterministically to 32 hex chars", () => {
    const h1 = ipHash("198.51.100.7", "secret-key-one-16chars");
    const h2 = ipHash("198.51.100.7", "secret-key-one-16chars");
    const h3 = ipHash("198.51.100.7", "secret-key-two-16chars");

    expect(h1).toMatch(/^[0-9a-f]{32}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});

describe("env & mail helpers", () => {
  it("getVerbalHash resolves VERBAL_CODE_HASH_<SLUG_UPPER_SNAKE>", () => {
    const prev = process.env.VERBAL_CODE_HASH_ORNEK_ETKINLIK;
    process.env.VERBAL_CODE_HASH_ORNEK_ETKINLIK = "abc123hash";
    try {
      expect(getVerbalHash("ornek-etkinlik")).toBe("abc123hash");
      expect(getVerbalHash("nonexistent-event")).toBeUndefined();
    } finally {
      if (prev === undefined) {
        delete process.env.VERBAL_CODE_HASH_ORNEK_ETKINLIK;
      } else {
        process.env.VERBAL_CODE_HASH_ORNEK_ETKINLIK = prev;
      }
    }
  });

  it("getEnv throws a clear error listing missing variables", () => {
    const saved = { ...process.env };
    delete process.env.SUPABASE_URL;
    delete process.env.QR_SECRET;
    try {
      expect(() => getEnv()).toThrow(/SUPABASE_URL/);
      expect(() => getEnv()).toThrow(/QR_SECRET/);
    } finally {
      Object.assign(process.env, saved);
    }
  });

  it("escapeHtml escapes HTML special characters", async () => {
    const actualMail = await vi.importActual<typeof import("./mail")>("./mail");
    expect(actualMail.escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;"
    );
  });
});
