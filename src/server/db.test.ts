import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { op: string; payload?: unknown; options?: unknown; eq?: unknown[] };

const calls: Call[] = [];
let upsertReturns: unknown[] = [];

vi.mock("./env", () => ({
  getEnv: () => ({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" }),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      upsert: (payload: unknown, options: unknown) => {
        calls.push({ op: "upsert", payload, options });
        return { select: async () => ({ data: upsertReturns, error: null }) };
      },
      update: (payload: unknown) => ({
        eq: async (...args: unknown[]) => {
          calls.push({ op: "update", payload, eq: args });
          return { error: null };
        },
      }),
    }),
  }),
}));

import { upsertMember } from "./db";

const input = {
  email: " Ayse@Example.com ",
  fullName: "Ayşe Yılmaz",
  units: ["ArGe"],
  consentAt: "2026-12-04T10:00:00.000Z",
  sourceEvent: "ornek-etkinlik",
};

describe("upsertMember", () => {
  beforeEach(() => {
    calls.length = 0;
    upsertReturns = [];
  });

  it("inserts a new member with its source event and does not update", async () => {
    upsertReturns = [{ email: "ayse@example.com" }];
    await upsertMember(input);

    expect(calls).toHaveLength(1);
    expect(calls[0].options).toEqual({ onConflict: "email", ignoreDuplicates: true });
    expect(calls[0].payload).toMatchObject({
      email: "ayse@example.com",
      source_event: "ornek-etkinlik",
    });
  });

  it("updates an existing member's details but keeps its original source event", async () => {
    await upsertMember(input);

    expect(calls.map((c) => c.op)).toEqual(["upsert", "update"]);
    expect(calls[1].eq).toEqual(["email", "ayse@example.com"]);
    expect(calls[1].payload).not.toHaveProperty("source_event");
    expect(calls[1].payload).not.toHaveProperty("created_at");
    expect(calls[1].payload).toMatchObject({ units: ["ArGe"] });
  });

  it("leaves an existing member untouched when updateExisting is false (demo)", async () => {
    await upsertMember({ ...input, sourceEvent: "demo", updateExisting: false });

    expect(calls.map((c) => c.op)).toEqual(["upsert"]);
  });
});
