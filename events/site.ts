import type { EventConfig } from "@/core/config/schema";
import example from "./example";

/**
 * This deployment's events (site-specific, like src/site.config.ts).
 * Add a new event file next to this one (copy events/example.ts) and list it
 * here; the last one is the base of the demo event.
 */
export const SITE_EVENTS: readonly EventConfig[] = [example];

/** Event the ops scripts and control panel act on when --event is not given. */
export const DEFAULT_EVENT_SLUG = "ornek-etkinlik";
