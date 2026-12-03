import type { EventConfig } from "@/core/config/schema";
import demo from "./demo";
import example from "./example";
import { SITE_EVENTS } from "./site";

/** The sample event is always available to the test suite, never to a live site
 * unless the site lists it in events/site.ts. */
function exampleEnabled(): boolean {
  return process.env.VITEST === "true";
}

const EVENTS: readonly EventConfig[] = [
  ...SITE_EVENTS,
  ...(exampleEnabled() && !SITE_EVENTS.some((e) => e.slug === example.slug)
    ? [example]
    : []),
];

const EVENTS_BY_SLUG = new Map<string, EventConfig>(
  EVENTS.map((event) => [event.slug, event])
);

/** The demo event exists only when CERTIFORM_DEMO=1 (local testing / rehearsals). */
function demoEnabled(): boolean {
  return process.env.CERTIFORM_DEMO === "1";
}

export function getEvent(slug: string): EventConfig | undefined {
  if (slug === demo.slug) {
    return demoEnabled() ? demo : undefined;
  }
  return EVENTS_BY_SLUG.get(slug);
}

export function listEvents(): EventConfig[] {
  return demoEnabled() ? [...EVENTS, demo] : [...EVENTS];
}
