import { parseArgs } from "node:util";
import { windowState } from "@/core/gate";
import { getOverride, getStats } from "@/server/admin-db";
import { DEFAULT_EVENT_SLUG, loadServerEnv, requireEvent } from "./_env";
import {
  c,
  fatal,
  formatIstanbulDateTime,
  hasActiveOverride,
  heading,
  ok,
  warn,
} from "./_ui";

const WATCH_INTERVAL_MS = 10_000;

async function renderOnce(
  slug: string,
  eventTitle: string,
  getWinState: () => "before" | "open" | "after",
  isWatch: boolean
): Promise<void> {
  const stats = await getStats(slug);
  let overrideActive = false;
  try {
    const ov = await getOverride(slug);
    overrideActive = hasActiveOverride(ov);
  } catch {
    // event_overrides tablosu yoksa istatistik gösterimini engelleme
  }

  if (isWatch) {
    process.stdout.write("\x1b[2J\x1b[H");
  }

  const nowStr = formatIstanbulDateTime(new Date());
  const win = getWinState();
  const winText =
    win === "open"
      ? c.green("AÇIK")
      : win === "before"
        ? c.yellow("HENÜZ AÇILMADI")
        : c.red("KAPANDI");

  console.log(heading(`Canlı Etkinlik Durumu — ${slug}`));
  console.log(`  Etkinlik        : ${eventTitle}`);
  console.log(`  Saat (İstanbul) : ${nowStr}  |  Pencere: ${winText}`);
  console.log("");
  console.log(`  Toplam Başvuru  : ${c.bold(String(stats.submissions))}`);
  console.log(`  Sertifika       : ${c.bold(String(stats.certificates))}`);
  console.log(
    `  E-posta Durumu  : ${c.green(`${stats.emailSent} gönderildi`)} | ${c.yellow(`${stats.emailPending} bekliyor`)} | ${stats.emailFailed > 0 ? c.red(`${stats.emailFailed} başarısız`) : `${stats.emailFailed} başarısız`}`
  );
  console.log(`  Kulüp Üyeliği   : ${c.bold(String(stats.members))}`);
  console.log(
    `  Son Kayıt       : ${stats.lastSubmissionAt ? formatIstanbulDateTime(stats.lastSubmissionAt) : c.dim("Henüz kayıt yok")}`
  );

  if (stats.emailFailed > 0) {
    console.log("");
    console.log(
      warn(
        `${stats.emailFailed} başarısız e-posta var. Yeniden göndermek için: npm run ops:resend -- --yes`
      )
    );
  } else if (stats.submissions > 0) {
    console.log("");
    console.log(ok("Başarısız e-posta yok."));
  }

  if (overrideActive) {
    console.log(
      warn(
        "Acil durum override ayarı AKTİF (detay: npm run ops:override -- show)."
      )
    );
  }

  if (isWatch) {
    console.log("");
    console.log(
      c.dim("Canlı izleme aktif (10 saniyede bir yenilenir — çıkmak için Ctrl+C)")
    );
  }
}

async function main(): Promise<void> {
  let slug = DEFAULT_EVENT_SLUG;
  let watch = false;
  try {
    const { values } = parseArgs({
      options: {
        event: { type: "string", default: DEFAULT_EVENT_SLUG },
        watch: { type: "boolean", default: false },
      },
      allowPositionals: false,
    });
    slug = values.event ?? DEFAULT_EVENT_SLUG;
    watch = values.watch ?? false;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  loadServerEnv();
  const event = requireEvent(slug);
  const getWinState = () => windowState(event, Date.now());

  if (!watch) {
    await renderOnce(event.slug, event.title, getWinState, false);
    return;
  }

  let running = true;
  process.on("SIGINT", () => {
    running = false;
    console.log("\nCanlı izleme sonlandırıldı.");
    process.exit(0);
  });

  while (running) {
    try {
      await renderOnce(event.slug, event.title, getWinState, true);
    } catch (err) {
      console.error(
        warn(
          `Yenileme hatası: ${err instanceof Error ? err.message : String(err)}`
        )
      );
    }
    await new Promise((resolve) => setTimeout(resolve, WATCH_INTERVAL_MS));
  }
}

main().catch((err) => {
  fatal(`Durum okunamadı: ${err instanceof Error ? err.message : String(err)}`);
});
