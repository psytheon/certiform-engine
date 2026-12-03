import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("./db", async () => {
  const actual = await vi.importActual<typeof import("./db")>("./db");
  return {
    ...actual,
    getSupabaseClient: vi.fn(),
  };
});

import { DbError, getSupabaseClient } from "./db";
import {
  deleteOverride,
  deleteSubmissionByCode,
  findByCode,
  getOverride,
  getStats,
  listMembers,
  listSubmissions,
  updateName,
  upsertOverride,
} from "./admin-db";

const mockedGetSupabaseClient = vi.mocked(getSupabaseClient);

interface QueryResult {
  data?: unknown;
  count?: number | null;
  error: { message: string; code?: string; details?: string | null } | null;
}

interface RecordedCall {
  table: string;
  op: "select" | "update" | "delete" | "upsert";
  payload?: unknown;
  options?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
}

/**
 * Builds a minimal chainable/thenable Supabase query builder mock.
 * Resolves sequentially from `queue` whenever awaited or terminated with
 * `maybeSingle()`, `single()`, or `returns()`.
 */
function createMockSupabase(queue: QueryResult[]) {
  const calls: RecordedCall[] = [];

  const nextResult = (): QueryResult => {
    const item = queue.shift();
    if (!item) {
      throw new Error("Unexpected Supabase query — mock queue is empty");
    }
    return item;
  };

  const from = vi.fn((table: string) => {
    const result = nextResult();
    const record: RecordedCall = {
      table,
      op: "select",
      filters: [],
    };
    calls.push(record);

    const builder: Record<string, unknown> = {
      select: vi.fn((cols?: string, opts?: unknown) => {
        if (record.op === "select") {
          record.payload = cols;
          record.options = opts;
        }
        return builder;
      }),
      update: vi.fn((payload: unknown) => {
        record.op = "update";
        record.payload = payload;
        return builder;
      }),
      delete: vi.fn(() => {
        record.op = "delete";
        return builder;
      }),
      upsert: vi.fn((payload: unknown, opts?: unknown) => {
        record.op = "upsert";
        record.payload = payload;
        record.options = opts;
        return builder;
      }),
      eq: vi.fn((...args: unknown[]) => {
        record.filters.push({ method: "eq", args });
        return builder;
      }),
      order: vi.fn((...args: unknown[]) => {
        record.filters.push({ method: "order", args });
        return builder;
      }),
      limit: vi.fn((...args: unknown[]) => {
        record.filters.push({ method: "limit", args });
        return builder;
      }),
      range: vi.fn((...args: unknown[]) => {
        record.filters.push({ method: "range", args });
        return builder;
      }),
      returns: vi.fn(() => builder),
      maybeSingle: vi.fn(async () => result),
      single: vi.fn(async () => result),
      then: (
        onFulfilled: (value: QueryResult) => unknown,
        onRejected?: (reason: unknown) => unknown
      ) => Promise.resolve(result).then(onFulfilled, onRejected),
    };

    return builder;
  });

  const client = { from } as unknown as SupabaseClient;
  mockedGetSupabaseClient.mockReturnValue(client);
  return { client, from, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("admin-db", () => {
  describe("getStats", () => {
    it("aggregates submission, certificate, email, and membership counts", async () => {
      createMockSupabase([
        { count: 42, error: null },
        { data: { created_at: "2026-12-02T14:25:00.000Z" }, error: null },
        { count: 41, error: null },
        { count: 38, error: null },
        { count: 2, error: null },
        { count: 1, error: null },
        { count: 15, error: null },
      ]);

      const stats = await getStats("ornek-etkinlik");

      expect(stats).toEqual({
        submissions: 42,
        certificates: 41,
        emailSent: 38,
        emailFailed: 2,
        emailPending: 1,
        members: 15,
        lastSubmissionAt: "2026-12-02T14:25:00.000Z",
      });
    });

    it("returns zeros and null lastSubmissionAt when event has no records", async () => {
      createMockSupabase([
        { count: 0, error: null },
        { data: null, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
      ]);

      const stats = await getStats("ornek-etkinlik");

      expect(stats).toEqual({
        submissions: 0,
        certificates: 0,
        emailSent: 0,
        emailFailed: 0,
        emailPending: 0,
        members: 0,
        lastSubmissionAt: null,
      });
    });

    it("throws DbError when a query fails", async () => {
      createMockSupabase([
        { count: null, error: { message: "connection refused", code: "08006" } },
        { data: null, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
        { count: 0, error: null },
      ]);

      await expect(getStats("ornek-etkinlik")).rejects.toThrow(DbError);
    });
  });

  describe("listSubmissions", () => {
    it("normalizes object, array, and null certificate joins", async () => {
      createMockSupabase([
        {
          data: [
            {
              id: "sub-1",
              created_at: "2026-12-02T13:00:00Z",
              full_name: "Ayşe Yılmaz",
              email: "ayse@example.com",
              answers: { department: "Yazılım", overall: 5 },
              certificates: { code: "ABCD234567", email_status: "sent" },
            },
            {
              id: "sub-2",
              created_at: "2026-12-02T13:05:00Z",
              full_name: "Mehmet Demir",
              email: "mehmet@example.com",
              answers: { department: "Fizik", overall: 4 },
              certificates: [{ code: "EFGH234567", email_status: "failed" }],
            },
            {
              id: "sub-3",
              created_at: "2026-12-02T13:10:00Z",
              full_name: "Ali Kaya",
              email: "ali@example.com",
              answers: null,
              certificates: null,
            },
          ],
          error: null,
        },
      ]);

      const rows = await listSubmissions("ornek-etkinlik");

      expect(rows).toEqual([
        {
          id: "sub-1",
          created_at: "2026-12-02T13:00:00Z",
          full_name: "Ayşe Yılmaz",
          email: "ayse@example.com",
          answers: { department: "Yazılım", overall: 5 },
          code: "ABCD234567",
          email_status: "sent",
        },
        {
          id: "sub-2",
          created_at: "2026-12-02T13:05:00Z",
          full_name: "Mehmet Demir",
          email: "mehmet@example.com",
          answers: { department: "Fizik", overall: 4 },
          code: "EFGH234567",
          email_status: "failed",
        },
        {
          id: "sub-3",
          created_at: "2026-12-02T13:10:00Z",
          full_name: "Ali Kaya",
          email: "ali@example.com",
          answers: {},
          code: null,
          email_status: null,
        },
      ]);
    });
  });

  describe("listMembers", () => {
    it("filters by source_event when slug is provided", async () => {
      const { calls } = createMockSupabase([
        {
          data: [
            {
              email: "ayse@example.com",
              full_name: "Ayşe Yılmaz",
              student_no: "230541001",
              phone: "05551234567",
              units: ["ArGe", "Eğitim"],
              department: "Yazılım",
              year: "3. Sınıf",
              consent_at: "2026-12-02T13:00:00Z",
              source_event: "ornek-etkinlik",
              created_at: "2026-12-02T13:00:00Z",
              updated_at: "2026-12-02T13:00:00Z",
            },
          ],
          error: null,
        },
      ]);

      const members = await listMembers("ornek-etkinlik");

      expect(members).toHaveLength(1);
      expect(members[0]?.units).toEqual(["ArGe", "Eğitim"]);
      expect(calls[0]?.filters).toContainEqual({
        method: "eq",
        args: ["source_event", "ornek-etkinlik"],
      });
    });

    it("omits source_event filter when slug is not provided", async () => {
      const { calls } = createMockSupabase([{ data: [], error: null }]);

      const members = await listMembers();

      expect(members).toEqual([]);
      expect(calls[0]?.filters.some((f) => f.method === "eq")).toBe(false);
    });
  });

  describe("findByCode", () => {
    it("normalizes code and returns certificate + submission", async () => {
      const { calls } = createMockSupabase([
        {
          data: {
            code: "K7QX2M9PLA",
            submission_id: "sub-99",
            event_slug: "ornek-etkinlik",
            full_name: "Zeynep Ak",
            issued_at: "2026-12-02T13:00:00Z",
            email_status: "sent",
            email_error: null,
            email_sent_at: "2026-12-02T13:00:05Z",
          },
          error: null,
        },
        {
          data: {
            id: "sub-99",
            event_slug: "ornek-etkinlik",
            email: "zeynep@example.com",
            full_name: "Zeynep Ak",
            answers: { fullName: "Zeynep Ak", email: "zeynep@example.com" },
            ip_hash: null,
            user_agent: null,
            created_at: "2026-12-02T13:00:00Z",
          },
          error: null,
        },
      ]);

      const found = await findByCode("  k7qx2m9pla ");

      expect(found).not.toBeNull();
      expect(found?.certificate.code).toBe("K7QX2M9PLA");
      expect(found?.submission.email).toBe("zeynep@example.com");
      expect(calls[0]?.filters).toContainEqual({
        method: "eq",
        args: ["code", "K7QX2M9PLA"],
      });
    });

    it("returns null when certificate does not exist", async () => {
      createMockSupabase([{ data: null, error: null }]);

      const found = await findByCode("NONEXIST99");

      expect(found).toBeNull();
    });
  });

  describe("updateName", () => {
    it("updates certificates.full_name, submissions.full_name, and answers.fullName", async () => {
      const { calls } = createMockSupabase([
        // findByCode -> certificate
        {
          data: {
            code: "K7QX2M9PLA",
            submission_id: "sub-99",
            event_slug: "ornek-etkinlik",
            full_name: "Zeynp Ak",
            issued_at: "2026-12-02T13:00:00Z",
            email_status: "sent",
            email_error: null,
            email_sent_at: "2026-12-02T13:00:05Z",
          },
          error: null,
        },
        // findByCode -> submission
        {
          data: {
            id: "sub-99",
            event_slug: "ornek-etkinlik",
            email: "zeynep@example.com",
            full_name: "Zeynp Ak",
            answers: {
              fullName: "Zeynp Ak",
              email: "zeynep@example.com",
              department: "Bilgisayar Müh.",
            },
            ip_hash: null,
            user_agent: null,
            created_at: "2026-12-02T13:00:00Z",
          },
          error: null,
        },
        // update certificates
        { error: null },
        // update submissions
        { error: null },
      ]);

      const updated = await updateName("k7qx2m9pla", "  Zeynep Ak  ");

      expect(updated).not.toBeNull();
      expect(updated?.certificate.full_name).toBe("Zeynep Ak");
      expect(updated?.submission.full_name).toBe("Zeynep Ak");
      expect(updated?.submission.answers).toEqual({
        fullName: "Zeynep Ak",
        email: "zeynep@example.com",
        department: "Bilgisayar Müh.",
      });

      expect(calls[2]).toMatchObject({
        table: "certificates",
        op: "update",
        payload: { full_name: "Zeynep Ak" },
      });
      expect(calls[3]).toMatchObject({
        table: "submissions",
        op: "update",
        payload: {
          full_name: "Zeynep Ak",
          answers: {
            fullName: "Zeynep Ak",
            email: "zeynep@example.com",
            department: "Bilgisayar Müh.",
          },
        },
      });
    });

    it("returns null when code is not found", async () => {
      createMockSupabase([{ data: null, error: null }]);

      const updated = await updateName("MISSING123", "Yeni İsim");
      expect(updated).toBeNull();
    });

    it("rejects empty names", async () => {
      await expect(updateName("K7QX2M9PLA", "   ")).rejects.toThrow();
    });
  });

  describe("deleteSubmissionByCode", () => {
    it("deletes submission by id when code exists", async () => {
      const { calls } = createMockSupabase([
        {
          data: {
            code: "K7QX2M9PLA",
            submission_id: "sub-del-1",
            event_slug: "ornek-etkinlik",
            full_name: "Test Kişi",
            issued_at: "2026-12-02T13:00:00Z",
            email_status: "sent",
            email_error: null,
            email_sent_at: null,
          },
          error: null,
        },
        {
          data: {
            id: "sub-del-1",
            event_slug: "ornek-etkinlik",
            email: "test@example.com",
            full_name: "Test Kişi",
            answers: {},
            ip_hash: null,
            user_agent: null,
            created_at: "2026-12-02T13:00:00Z",
          },
          error: null,
        },
        { error: null },
      ]);

      const deleted = await deleteSubmissionByCode("K7QX2M9PLA");

      expect(deleted).toBe(true);
      expect(calls[2]).toMatchObject({
        table: "submissions",
        op: "delete",
        filters: [{ method: "eq", args: ["id", "sub-del-1"] }],
      });
    });

    it("returns false without deleting when code is missing", async () => {
      const { calls } = createMockSupabase([{ data: null, error: null }]);

      const deleted = await deleteSubmissionByCode("MISSING123");

      expect(deleted).toBe(false);
      expect(calls).toHaveLength(1);
    });
  });

  describe("event_overrides helpers", () => {
    it("getOverride returns null when no row exists", async () => {
      createMockSupabase([{ data: null, error: null }]);

      const row = await getOverride("ornek-etkinlik");
      expect(row).toBeNull();
    });

    it("upsertOverride merges patch onto defaults when no existing row", async () => {
      const returnedRow = {
        slug: "ornek-etkinlik",
        window_mode: "auto",
        disable_qr: true,
        disable_verbal_code: false,
        disable_turnstile: false,
        note: "Projeksiyon arızalı",
        updated_at: "2026-12-02T13:15:00.000Z",
      };

      const { calls } = createMockSupabase([
        { data: null, error: null },
        { data: returnedRow, error: null },
      ]);

      const result = await upsertOverride("ornek-etkinlik", {
        disable_qr: true,
        note: "Projeksiyon arızalı",
      });

      expect(result).toEqual(returnedRow);
      expect(calls[1]).toMatchObject({
        table: "event_overrides",
        op: "upsert",
        options: { onConflict: "slug" },
        payload: expect.objectContaining({
          slug: "ornek-etkinlik",
          window_mode: "auto",
          disable_qr: true,
          disable_verbal_code: false,
          disable_turnstile: false,
          note: "Projeksiyon arızalı",
        }),
      });
    });

    it("upsertOverride preserves existing flags when patching another field", async () => {
      const existing = {
        slug: "ornek-etkinlik",
        window_mode: "open",
        disable_qr: true,
        disable_verbal_code: false,
        disable_turnstile: false,
        note: "Eski not",
        updated_at: "2026-12-02T13:10:00.000Z",
      };
      const updated = {
        ...existing,
        disable_verbal_code: true,
        updated_at: "2026-12-02T13:20:00.000Z",
      };

      const { calls } = createMockSupabase([
        { data: existing, error: null },
        { data: updated, error: null },
      ]);

      const result = await upsertOverride("ornek-etkinlik", {
        disable_verbal_code: true,
      });

      expect(result.disable_qr).toBe(true);
      expect(result.disable_verbal_code).toBe(true);
      expect(calls[1]?.payload).toMatchObject({
        window_mode: "open",
        disable_qr: true,
        disable_verbal_code: true,
        disable_turnstile: false,
        note: "Eski not",
      });
    });

    it("deleteOverride deletes by slug", async () => {
      const { calls } = createMockSupabase([{ error: null }]);

      await deleteOverride("ornek-etkinlik");

      expect(calls[0]).toMatchObject({
        table: "event_overrides",
        op: "delete",
        filters: [{ method: "eq", args: ["slug", "ornek-etkinlik"] }],
      });
    });
  });
});
