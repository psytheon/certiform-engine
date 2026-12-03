import { z } from "zod";
import { siteConfig } from "@/site.config";

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }
  return value;
};

const optionalNonEmptyString = z.preprocess(
  emptyToUndefined,
  z.string().min(1).optional()
);

const EnvSchema = z.object({
  SUPABASE_URL: z.url("Must be a valid URL"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, "Required"),
  QR_SECRET: z.string().min(16, "Must be at least 16 characters"),
  SESSION_SECRET: z.string().min(16, "Must be at least 16 characters"),
  ADMIN_KEY: z.string().min(16, "Must be at least 16 characters"),
  GMAIL_USER: z.email("Must be a valid email address"),
  GMAIL_APP_PASSWORD: z.string().min(1, "Required"),
  MAIL_FROM_NAME: z.preprocess(
    emptyToUndefined,
    z.string().min(1).default(siteConfig.siteTitle)
  ),
  TURNSTILE_SITE_KEY: optionalNonEmptyString,
  TURNSTILE_SECRET: optionalNonEmptyString,
  PUBLIC_BASE_URL: z.url("Must be a valid URL"),
});

export type ServerEnv = z.infer<typeof EnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Lazily reads and validates server environment variables.
 * Throws a descriptive error listing all missing or invalid keys.
 */
export function getEnv(): ServerEnv {
  const isTest =
    process.env.NODE_ENV === "test" || process.env.VITEST === "true";

  if (cachedEnv && !isTest) {
    return cachedEnv;
  }

  const parsed = EnvSchema.safeParse({
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    QR_SECRET: process.env.QR_SECRET,
    SESSION_SECRET: process.env.SESSION_SECRET,
    ADMIN_KEY: process.env.ADMIN_KEY,
    GMAIL_USER: process.env.GMAIL_USER,
    GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD,
    MAIL_FROM_NAME: process.env.MAIL_FROM_NAME,
    TURNSTILE_SITE_KEY: process.env.TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET: process.env.TURNSTILE_SECRET,
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL,
  });

  if (!parsed.success) {
    const missingOrInvalid = parsed.error.issues.map((issue) => {
      const key = issue.path.length > 0 ? issue.path.join(".") : "(unknown)";
      return `${key} (${issue.message})`;
    });
    throw new Error(
      `Missing or invalid environment variables: ${missingOrInvalid.join(", ")}`
    );
  }

  if (!isTest) {
    cachedEnv = parsed.data;
  }

  return parsed.data;
}

/**
 * Clears cached environment variables (useful in tests or runtime reloads).
 */
export function resetEnvCache(): void {
  cachedEnv = null;
}

/**
 * Reads VERBAL_CODE_HASH_<SLUG_UPPER_SNAKE> from process.env.
 * Example: "ornek-etkinlik" -> VERBAL_CODE_HASH_ORNEK_ETKINLIK
 */
export function getVerbalHash(slug: string): string | undefined {
  const upperSnake = slug
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!upperSnake) {
    return undefined;
  }

  const raw = process.env[`VERBAL_CODE_HASH_${upperSnake}`];
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}
