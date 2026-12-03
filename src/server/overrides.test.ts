import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockFrom = vi.fn(() => ({ select: mockSelect }));

vi.mock("@/server/db", () => ({
  getSupabaseClient: vi.fn(() => ({
    from: mockFrom,
  })),
}));

import { getEvent } from "@/app/_lib/events";
import type { EventConfig } from "@/core/config/schema";
import { windowState } from "@/core/gate";
import { getSupabaseClient } from "@/server/db";
import {
  applyOverride,
  clearOverrideCache,
  fetchOverride,
  getLiveEvent,
  type EventOverride,
} from "@/server/overrides";

function getBaseEvent(): EventConfig {
  const event = getEvent("ornek-etkinlik");
  if (!event) {
    throw new Error("Expected ornek-etkinlik event config to exist");
  }
  // Fixture with every gate enabled, independent of the live event's current settings.
  return { ...event, gate: { ...event.gate, verbalCode: { enabled: true } } };
}

describe("overrides", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-02T14:00:00+03:00"));
    vi.clearAllMocks();
    clearOverrideCache();
    vi.mocked(getSupabaseClient).mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof getSupabaseClient>);
  });

  afterEach(() => {
    vi.useRealTimers();
    clearOverrideCache();
  });

  describe("applyOverride", () => {
    it("returns a new object matching the input when override is null and never mutates input", () => {
      const base = getBaseEvent();
      const snapshot = structuredClone(base);

      const result = applyOverride(base, null);

      expect(result).not.toBe(base);
      expect(result.window).not.toBe(base.window);
      expect(result.gate).not.toBe(base.gate);
      expect(result).toEqual(snapshot);
      expect(base).toEqual(snapshot);
    });

    it("forces window open when windowMode is 'open'", () => {
      const base = getBaseEvent();
      const override: EventOverride = {
        windowMode: "open",
        disableQr: false,
        disableVerbalCode: false,
        disableTurnstile: false,
        closesAt: null,
        note: "extended",
      };

      const result = applyOverride(base, override);

      expect(result.window).toEqual({
        opensAt: "2000-01-01T00:00:00+00:00",
        closesAt: "2100-01-01T00:00:00+00:00",
      });
      expect(windowState(result, Date.parse("2026-12-02T23:59:00+03:00"))).toBe("open");
      expect(base.window.opensAt).toBe("2026-12-02T12:45:00+03:00");
    });

    it("extends the closing time when closesAt is set in auto mode", () => {
      const base = getBaseEvent();
      const result = applyOverride(base, {
        windowMode: "auto",
        disableQr: false,
        disableVerbalCode: false,
        disableTurnstile: false,
        closesAt: "2026-12-02T19:30:00+03:00",
        note: null,
      });
      expect(result.window.opensAt).toBe(base.window.opensAt);
      expect(result.window.closesAt).toBe("2026-12-02T19:30:00+03:00");
      expect(windowState(result, Date.parse("2026-12-02T19:00:00+03:00"))).toBe("open");
      expect(windowState(base, Date.parse("2026-12-02T19:00:00+03:00"))).toBe("after");
    });

    it("lets 'closed' win over an extended closesAt", () => {
      const result = applyOverride(getBaseEvent(), {
        windowMode: "closed",
        disableQr: false,
        disableVerbalCode: false,
        disableTurnstile: false,
        closesAt: "2026-12-02T19:30:00+03:00",
        note: null,
      });
      expect(windowState(result, Date.parse("2026-12-02T15:00:00+03:00"))).toBe("after");
    });

    it("forces window closed when windowMode is 'closed'", () => {
      const base = getBaseEvent();
      const override: EventOverride = {
        windowMode: "closed",
        disableQr: false,
        disableVerbalCode: false,
        disableTurnstile: false,
        closesAt: null,
        note: "closed early",
      };

      const result = applyOverride(base, override);

      expect(result.window).toEqual({
        opensAt: "2000-01-01T00:00:00+00:00",
        closesAt: "2000-01-01T00:00:01+00:00",
      });
      expect(windowState(result, Date.parse("2026-12-02T14:00:00+03:00"))).toBe("after");
      expect(base.window.closesAt).toBe("2026-12-02T15:45:00+03:00");
    });

    it("disables rotatingQr without mutating the original config", () => {
      const base = getBaseEvent();
      const snapshot = structuredClone(base);
      const override: EventOverride = {
        windowMode: "auto",
        disableQr: true,
        disableVerbalCode: false,
        disableTurnstile: false,
        closesAt: null,
        note: null,
      };

      const result = applyOverride(base, override);

      expect(result.gate.rotatingQr).toBeUndefined();
      expect(result.gate.verbalCode).toEqual({ enabled: true });
      expect(base).toEqual(snapshot);
    });

    it("disables verbalCode without mutating the original config", () => {
      const base = getBaseEvent();
      const snapshot = structuredClone(base);
      const override: EventOverride = {
        windowMode: "auto",
        disableQr: false,
        disableVerbalCode: true,
        disableTurnstile: false,
        closesAt: null,
        note: null,
      };

      const result = applyOverride(base, override);

      expect(result.gate.verbalCode).toBeUndefined();
      expect(result.gate.rotatingQr).toEqual({ periodSec: 30, sessionMin: 15 });
      expect(base).toEqual(snapshot);
    });
  });

  describe("fetchOverride", () => {
    it("maps a Supabase row to EventOverride and caches hits within 5 seconds", async () => {
      mockMaybeSingle.mockResolvedValueOnce({
        data: {
          slug: "ornek-etkinlik",
          window_mode: "open",
          disable_qr: true,
          disable_verbal_code: false,
          disable_turnstile: true,
          note: "wifi issue",
        },
        error: null,
      });

      const first = await fetchOverride("ornek-etkinlik");
      expect(first).toEqual({
        windowMode: "open",
        disableQr: true,
        disableVerbalCode: false,
        disableTurnstile: true,
        closesAt: null,
        note: "wifi issue",
      });
      expect(mockFrom).toHaveBeenCalledWith("event_overrides");
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

      // Within 5s: served from cache
      vi.advanceTimersByTime(4_999);
      const second = await fetchOverride("ornek-etkinlik");
      expect(second).toEqual(first);
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

      // At 5s+: re-fetches from Supabase
      mockMaybeSingle.mockResolvedValueOnce({
        data: null,
        error: null,
      });
      vi.advanceTimersByTime(1);
      const third = await fetchOverride("ornek-etkinlik");
      expect(third).toBeNull();
      expect(mockMaybeSingle).toHaveBeenCalledTimes(2);
    });

    it("caches null (no override row) within 5 seconds", async () => {
      mockMaybeSingle.mockResolvedValueOnce({
        data: null,
        error: null,
      });

      expect(await fetchOverride("ornek-etkinlik")).toBeNull();
      vi.advanceTimersByTime(2_000);
      expect(await fetchOverride("ornek-etkinlik")).toBeNull();
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    });

    it("returns null and logs error when Supabase returns an error", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      mockMaybeSingle.mockResolvedValueOnce({
        data: null,
        error: { message: "relation event_overrides does not exist" },
      });

      const result = await fetchOverride("ornek-etkinlik");

      expect(result).toBeNull();
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it("returns null and logs error when getSupabaseClient throws", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(getSupabaseClient).mockImplementationOnce(() => {
        throw new Error("missing SUPABASE_URL");
      });

      const result = await fetchOverride("ornek-etkinlik");

      expect(result).toBeNull();
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe("getLiveEvent", () => {
    it("returns undefined for unknown slug without querying Supabase", async () => {
      const result = await getLiveEvent("nonexistent-slug");

      expect(result).toBeUndefined();
      expect(getSupabaseClient).not.toHaveBeenCalled();
    });

    it("merges static event config with active overrides and sets skipTurnstile", async () => {
      mockMaybeSingle.mockResolvedValueOnce({
        data: {
          slug: "ornek-etkinlik",
          window_mode: "open",
          disable_qr: true,
          disable_verbal_code: true,
          disable_turnstile: true,
          note: "full bypass",
        },
        error: null,
      });

      const live = await getLiveEvent("ornek-etkinlik");

      expect(live).toBeDefined();
      expect(live?.skipTurnstile).toBe(true);
      expect(live?.event.gate.rotatingQr).toBeUndefined();
      expect(live?.event.gate.verbalCode).toBeUndefined();
      expect(live?.event.window.closesAt).toBe("2100-01-01T00:00:00+00:00");
    });
  });
});
