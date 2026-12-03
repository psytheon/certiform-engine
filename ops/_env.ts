import { loadEnvConfig } from "@next/env";
import { getEvent } from "../events";
import type { EventConfig } from "@/core/config/schema";
import { getEnv, type ServerEnv } from "@/server/env";

export { DEFAULT_EVENT_SLUG } from "../events/site";

export const ALL_REQUIRED_ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "QR_SECRET",
  "SESSION_SECRET",
  "ADMIN_KEY",
  "GMAIL_USER",
  "GMAIL_APP_PASSWORD",
  "PUBLIC_BASE_URL",
] as const;

export type RequiredEnvKey = (typeof ALL_REQUIRED_ENV_KEYS)[number];

let envLoaded = false;

/**
 * Loads .env.local / .env via @next/env (production mode so .env.local is always picked up).
 */
export function initEnv(): void {
  if (!envLoaded) {
    loadEnvConfig(process.cwd(), false);
    envLoaded = true;
  }
}

/**
 * Loads environment variables and verifies that the requested keys are present.
 * Never prints secret values. Exits with code 1 and a clear Turkish message if missing.
 */
export function ensureEnv(
  requiredKeys: readonly string[] = ALL_REQUIRED_ENV_KEYS
): void {
  initEnv();

  const missing = requiredKeys.filter((key) => {
    const val = process.env[key];
    return typeof val !== "string" || val.trim().length === 0;
  });

  if (missing.length > 0) {
    console.error(
      `\x1b[31m❌ Eksik ortam değişkenleri (.env.local dosyasını kontrol edin):\x1b[0m`
    );
    for (const key of missing) {
      console.error(`   - ${key}`);
    }
    process.exit(1);
  }
}

/**
 * Loads environment variables, validates all server env keys via getEnv(),
 * and exits with a Turkish error message on failure (never printing secret values).
 */
export function loadServerEnv(): ServerEnv {
  ensureEnv(ALL_REQUIRED_ENV_KEYS);
  try {
    return getEnv();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `\x1b[31m❌ Ortam değişkeni doğrulama hatası (.env.local):\x1b[0m ${message}`
    );
    process.exit(1);
  }
}

/**
 * Looks up an event config by slug or exits with a clear Turkish error message.
 */
export function requireEvent(slug: string): EventConfig {
  const event = getEvent(slug);
  if (!event) {
    console.error(
      `\x1b[31m❌ Etkinlik bulunamadı:\x1b[0m "${slug}" (events/index.ts içinde tanımlı değil)`
    );
    process.exit(1);
  }
  return event;
}
