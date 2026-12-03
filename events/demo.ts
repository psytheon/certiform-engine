import { defineEvent } from "@/core/config/schema";
import { SITE_EVENTS } from "./site";

/** The demo copies the site's latest event, so a rehearsal shows the real form and certificate. */
const base = SITE_EVENTS[SITE_EVENTS.length - 1];

/**
 * Demo / smoke-test event. Same form as the real event but always open and
 * without a verbal code. Only registered when CERTIFORM_DEMO=1 (see index.ts),
 * so it never exists in production unless explicitly enabled.
 */
export default defineEvent({
  ...base,
  slug: "demo",
  title: "Demo Etkinliği (Test)",
  series: { name: "certiform Demo", index: 1 },
  window: {
    opensAt: "2026-01-01T00:00:00+03:00",
    closesAt: "2027-12-31T23:59:00+03:00",
  },
  gate: {
    rotatingQr: { periodSec: 30, sessionMin: 15 },
  },
});
