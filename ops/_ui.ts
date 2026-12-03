import type { EventOverrideRow, WindowMode } from "@/server/admin-db";

const USE_COLOR = !process.env.NO_COLOR;

function wrap(code: string, text: string): string {
  return USE_COLOR ? `\x1b[${code}m${text}\x1b[0m` : text;
}

export const c = {
  bold: (s: string) => wrap("1", s),
  dim: (s: string) => wrap("2", s),
  red: (s: string) => wrap("31", s),
  green: (s: string) => wrap("32", s),
  yellow: (s: string) => wrap("33", s),
  cyan: (s: string) => wrap("36", s),
};

export function ok(message: string): string {
  return `✅ ${c.green(message)}`;
}

export function warn(message: string): string {
  return `⚠️  ${c.yellow(message)}`;
}

export function fail(message: string): string {
  return `❌ ${c.red(message)}`;
}

export function heading(title: string): string {
  return `\n${c.bold(c.cyan(title))}`;
}

export function fatal(message: string): never {
  console.error(fail(message));
  process.exit(1);
}

/**
 * Formats an ISO string or Date in Europe/Istanbul timezone (dd.MM.yyyy HH:mm:ss).
 */
export function formatIstanbulDateTime(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return String(input);
  }
  const parts = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${get("day")}.${get("month")}.${get("year")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

/**
 * Formats a Windows-filename-safe timestamp in Europe/Istanbul (YYYYMMDD-HHmmss).
 */
export function formatFileTimestamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  return `${get("year")}${get("month")}${get("day")}-${get("hour")}${get("minute")}${get("second")}`;
}

export interface EffectiveOverrideState {
  window_mode: WindowMode;
  disable_qr: boolean;
  disable_verbal_code: boolean;
  disable_turnstile: boolean;
  closes_at: string | null;
  note: string | null;
  updated_at: string | null;
  hasRow: boolean;
}

export function resolveOverrideState(
  row: EventOverrideRow | null
): EffectiveOverrideState {
  if (!row) {
    return {
      window_mode: "auto",
      disable_qr: false,
      disable_verbal_code: false,
      disable_turnstile: false,
      closes_at: null,
      note: null,
      updated_at: null,
      hasRow: false,
    };
  }
  return {
    window_mode: row.window_mode,
    disable_qr: row.disable_qr,
    disable_verbal_code: row.disable_verbal_code,
    disable_turnstile: row.disable_turnstile,
    closes_at: row.closes_at ?? null,
    note: row.note,
    updated_at: row.updated_at,
    hasRow: true,
  };
}

export function hasActiveOverride(row: EventOverrideRow | null): boolean {
  if (!row) return false;
  return (
    row.window_mode !== "auto" ||
    row.disable_qr ||
    row.disable_verbal_code ||
    row.disable_turnstile ||
    Boolean(row.closes_at)
  );
}

/**
 * Prints the current override status table for an event, highlighting non-default settings with ⚠️.
 */
export function printOverrideTable(
  slug: string,
  row: EventOverrideRow | null
): void {
  const state = resolveOverrideState(row);
  const active = hasActiveOverride(row);

  const windowLabel =
    state.window_mode === "auto"
      ? c.green("auto (varsayılan)")
      : state.window_mode === "open"
        ? c.yellow("open (ZORLA AÇIK) ⚠️")
        : c.yellow("closed (ZORLA KAPALI) ⚠️");

  const flagLabel = (disabled: boolean, normalText: string, offText: string) =>
    disabled ? c.yellow(`${offText} ⚠️`) : c.green(`${normalText} (varsayılan)`);

  console.log(heading(`Override Durumu — ${slug}`));
  console.log(`  Pencere (window_mode)     : ${windowLabel}`);
  console.log(
    `  Dönen QR (disable_qr)     : ${flagLabel(state.disable_qr, "açık", "DEVRE DIŞI")}`
  );
  console.log(
    `  Sözlü Kod (disable_verbal): ${flagLabel(state.disable_verbal_code, "açık", "DEVRE DIŞI")}`
  );
  console.log(
    `  Turnstile (disable_turnst): ${flagLabel(state.disable_turnstile, "açık", "DEVRE DIŞI")}`
  );
  if (state.closes_at) {
    console.log(
      `  Kapanış (uzatılmış)       : ${c.yellow(formatIstanbulDateTime(state.closes_at) + " ⚠️")}`
    );
  }
  if (state.note) {
    console.log(`  Not                       : ${state.note}`);
  }
  if (state.updated_at) {
    console.log(
      `  Son Güncelleme            : ${formatIstanbulDateTime(state.updated_at)}`
    );
  }
  if (active) {
    console.log(
      warn(
        "Varsayılan dışı acil durum ayarı AKTİF! Etkinlik sonunda `npm run ops:override -- reset` ile sıfırlayın."
      )
    );
  } else {
    console.log(ok("Tüm kapı ve pencere ayarları varsayılan durumda."));
  }
}
