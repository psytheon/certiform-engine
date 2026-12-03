import { parseArgs } from "node:util";
import {
  deleteOverride,
  getOverride,
  upsertOverride,
  type EventOverridePatch,
  type EventOverrideRow,
} from "@/server/admin-db";
import { DEFAULT_EVENT_SLUG, loadServerEnv, requireEvent } from "./_env";
import { c, fatal, formatIstanbulDateTime, ok, printOverrideTable } from "./_ui";

const VALID_ACTIONS = [
  "show",
  "open",
  "closed",
  "auto",
  "no-qr",
  "qr",
  "no-code",
  "code",
  "no-turnstile",
  "turnstile",
  "extend",
  "reset",
] as const;

type OverrideAction = (typeof VALID_ACTIONS)[number];

function isValidAction(value: string): value is OverrideAction {
  return (VALID_ACTIONS as readonly string[]).includes(value);
}

function patchForAction(
  action: Exclude<OverrideAction, "show" | "reset" | "extend">,
  note: string | undefined
): EventOverridePatch {
  const base: EventOverridePatch = note !== undefined ? { note } : {};
  switch (action) {
    case "open":
      return { ...base, window_mode: "open" };
    case "closed":
      return { ...base, window_mode: "closed" };
    case "auto":
      return { ...base, window_mode: "auto" };
    case "no-qr":
      return { ...base, disable_qr: true };
    case "qr":
      return { ...base, disable_qr: false };
    case "no-code":
      return { ...base, disable_verbal_code: true };
    case "code":
      return { ...base, disable_verbal_code: false };
    case "no-turnstile":
      return { ...base, disable_turnstile: true };
    case "turnstile":
      return { ...base, disable_turnstile: false };
  }
}

async function main(): Promise<void> {
  let slug = DEFAULT_EVENT_SLUG;
  let note: string | undefined;
  let minutesRaw: string | undefined;
  let actionRaw = "show";

  try {
    const { values, positionals } = parseArgs({
      options: {
        event: { type: "string", default: DEFAULT_EVENT_SLUG },
        note: { type: "string" },
        minutes: { type: "string" },
      },
      allowPositionals: true,
    });
    slug = values.event ?? DEFAULT_EVENT_SLUG;
    note = values.note;
    minutesRaw = values.minutes;
    if (positionals.length > 1) {
      fatal(
        `Yalnızca tek bir eylem verilebilir. Geçerli eylemler: ${VALID_ACTIONS.join(", ")}`
      );
    }
    actionRaw = (positionals[0] ?? "show").trim().toLowerCase();
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!isValidAction(actionRaw)) {
    fatal(
      `Bilinmeyen eylem: "${actionRaw}". Geçerli eylemler: ${VALID_ACTIONS.join(" | ")}`
    );
  }

  loadServerEnv();
  const event = requireEvent(slug);

  let row: EventOverrideRow | null;
  if (actionRaw === "show") {
    row = await getOverride(event.slug);
    printOverrideTable(event.slug, row);
    return;
  }

  if (actionRaw === "extend") {
    const minutes = Number(minutesRaw ?? "30");
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 24 * 60) {
      fatal("--minutes 1 ile 1440 arasında bir tam sayı olmalı (örnek: --minutes 60).");
    }
    const current = await getOverride(event.slug);
    // Extend from whichever is later: the current closing time or now
    // (so a form that already closed re-opens for N minutes from now).
    const currentCloseMs = Date.parse(current?.closes_at ?? event.window.closesAt);
    const baseMs = Math.max(Date.now(), Number.isNaN(currentCloseMs) ? 0 : currentCloseMs);
    const newClose = new Date(baseMs + minutes * 60_000).toISOString();
    row = await upsertOverride(event.slug, {
      window_mode: "auto",
      closes_at: newClose,
      ...(note !== undefined ? { note } : {}),
    });
    console.log(
      ok(`Form kapanışı ${minutes} dakika uzatıldı → yeni kapanış: ${formatIstanbulDateTime(newClose)}`)
    );
    printOverrideTable(event.slug, row);
  } else if (actionRaw === "reset") {
    await deleteOverride(event.slug);
    console.log(ok(`"${event.slug}" için tüm override ayarları sıfırlandı.`));
    printOverrideTable(event.slug, null);
  } else {
    const patch = patchForAction(actionRaw, note);
    row = await upsertOverride(event.slug, patch);
    console.log(ok(`Override güncellendi (${actionRaw}).`));
    printOverrideTable(event.slug, row);
  }

  console.log(
    c.dim(
      "Canlı sitede yaklaşık 5 saniye içinde (redeploy gerekmeden) devreye girer."
    )
  );
}

main().catch((err) => {
  fatal(`Override işlemi başarısız: ${err instanceof Error ? err.message : String(err)}`);
});
