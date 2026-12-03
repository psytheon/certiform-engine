import { getEvent } from "@/app/_lib/events";
import type { EventConfig } from "@/core/config/schema";
import { getSupabaseClient } from "@/server/db";

export type WindowMode = "auto" | "open" | "closed";

export type EventOverride = {
  windowMode: WindowMode;
  disableQr: boolean;
  disableVerbalCode: boolean;
  disableTurnstile: boolean;
  /** ISO timestamp; replaces the configured closing time when windowMode is "auto". */
  closesAt: string | null;
  note: string | null;
};

export interface LiveEventResult {
  event: EventConfig;
  skipTurnstile: boolean;
  override?: EventOverride | null;
}

interface EventOverrideRow {
  slug: string;
  window_mode: string;
  disable_qr: boolean;
  disable_verbal_code: boolean;
  disable_turnstile: boolean;
  closes_at: string | null;
  note: string | null;
}

const CACHE_TTL_MS = 5_000;

const FORCE_OPEN_WINDOW = {
  opensAt: "2000-01-01T00:00:00+00:00",
  closesAt: "2100-01-01T00:00:00+00:00",
} as const;

const FORCE_CLOSED_WINDOW = {
  opensAt: "2000-01-01T00:00:00+00:00",
  closesAt: "2000-01-01T00:00:01+00:00",
} as const;

interface CacheEntry {
  value: EventOverride | null;
  fetchedAt: number;
}

const overrideCache = new Map<string, CacheEntry>();

export function clearOverrideCache(): void {
  overrideCache.clear();
}

function parseWindowMode(value: unknown): WindowMode {
  if (value === "open" || value === "closed" || value === "auto") {
    return value;
  }
  return "auto";
}

/**
 * Fetches runtime emergency overrides for an event slug from Supabase,
 * using a 5-second per-slug in-memory cache.
 * Fail-safe: logs any error and returns null so the site keeps running with static config.
 */
export async function fetchOverride(slug: string): Promise<EventOverride | null> {
  const now = Date.now();
  const cached = overrideCache.get(slug);
  if (cached && now >= cached.fetchedAt && now - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.value;
  }

  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from("event_overrides")
      .select("slug, window_mode, disable_qr, disable_verbal_code, disable_turnstile, closes_at, note")
      .eq("slug", slug)
      .maybeSingle<EventOverrideRow>();

    if (error) {
      console.error(`[overrides] Failed to fetch override for "${slug}":`, error);
      return null;
    }

    const override: EventOverride | null = data
      ? {
          windowMode: parseWindowMode(data.window_mode),
          disableQr: Boolean(data.disable_qr),
          disableVerbalCode: Boolean(data.disable_verbal_code),
          disableTurnstile: Boolean(data.disable_turnstile),
          closesAt: typeof data.closes_at === "string" ? data.closes_at : null,
          note: typeof data.note === "string" ? data.note : null,
        }
      : null;

    overrideCache.set(slug, { value: override, fetchedAt: now });
    return override;
  } catch (err) {
    console.error(`[overrides] Unexpected error fetching override for "${slug}":`, err);
    return null;
  }
}

/**
 * Applies runtime emergency overrides onto a static EventConfig without mutating the input.
 */
export function applyOverride(
  event: EventConfig,
  o: EventOverride | null
): EventConfig {
  const nextWindow =
    o?.windowMode === "open"
      ? { ...FORCE_OPEN_WINDOW }
      : o?.windowMode === "closed"
        ? { ...FORCE_CLOSED_WINDOW }
        : o?.closesAt && !Number.isNaN(Date.parse(o.closesAt))
          ? { ...event.window, closesAt: o.closesAt }
          : { ...event.window };

  const nextGate: EventConfig["gate"] = {
    ...event.gate,
    rotatingQr: o?.disableQr
      ? undefined
      : event.gate.rotatingQr
        ? { ...event.gate.rotatingQr }
        : undefined,
    verbalCode: o?.disableVerbalCode
      ? undefined
      : event.gate.verbalCode
        ? { ...event.gate.verbalCode }
        : undefined,
  };

  return {
    ...event,
    window: nextWindow,
    gate: nextGate,
  };
}

/**
 * Loads the static event config and merges any active runtime override from Supabase.
 */
export async function getLiveEvent(
  slug: string
): Promise<LiveEventResult | undefined> {
  const base = getEvent(slug);
  if (!base) {
    return undefined;
  }

  const override = await fetchOverride(slug);
  return {
    event: applyOverride(base, override),
    skipTurnstile: override?.disableTurnstile === true,
    override,
  };
}
