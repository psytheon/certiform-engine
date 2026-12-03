import type { EventConfig } from "@/core/config/schema";

export type WindowState = "before" | "open" | "after";

/**
 * Determines whether the event submission window is before opening, currently open,
 * or after closing at the given unix millisecond timestamp.
 * Uses half-open interval semantics: [opensAt, closesAt).
 */
export function windowState(event: EventConfig, nowMs: number): WindowState {
  if (!Number.isFinite(nowMs)) {
    throw new RangeError("nowMs must be a finite number");
  }

  const opensMs = Date.parse(event.window.opensAt);
  const closesMs = Date.parse(event.window.closesAt);
  if (Number.isNaN(opensMs) || Number.isNaN(closesMs)) {
    throw new Error("Event window timestamps must be valid ISO datetimes");
  }

  if (nowMs < opensMs) {
    return "before";
  }
  if (nowMs >= closesMs) {
    return "after";
  }
  return "open";
}
