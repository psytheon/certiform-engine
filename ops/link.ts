/**
 * Copies the projector (present) link for an event to the clipboard so it can be
 * sent to whoever runs the projector (e.g. via WhatsApp). The link carries a
 * per-event projector key (it opens only this event's QR screen, never another
 * event's) and is copied rather than printed in full.
 *
 * Usage: npm run ops:link [-- --event <slug>]
 */
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { presenterKey } from "@/app/_lib/security";
import { DEFAULT_EVENT_SLUG, ensureEnv, requireEvent } from "./_env";
import { c, fatal, ok, warn } from "./_ui";

function copyToClipboard(text: string): boolean {
  const cmd =
    process.platform === "win32" ? "clip" : process.platform === "darwin" ? "pbcopy" : "xclip";
  const args = process.platform === "linux" ? ["-selection", "clipboard"] : [];
  const res = spawnSync(cmd, args, { input: text, shell: process.platform === "win32" });
  return res.status === 0;
}

function main(): void {
  const { values } = parseArgs({
    options: {
      event: { type: "string", default: DEFAULT_EVENT_SLUG },
      // --form: the plain participant form link (no key), for emergencies when the QR fails
      form: { type: "boolean", default: false },
    },
  });
  ensureEnv(["PUBLIC_BASE_URL", "ADMIN_KEY"]);
  const event = requireEvent(values.event ?? DEFAULT_EVENT_SLUG);

  const base = (process.env.PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");

  if (values.form) {
    const formUrl = `${base}/e/${encodeURIComponent(event.slug)}`;
    const copied = copyToClipboard(formUrl);
    console.log(`   ${c.bold(formUrl)}`);
    if (copied) console.log(ok("Form linki panoya da kopyalandı."));
    return;
  }

  const adminKey = process.env.ADMIN_KEY ?? "";
  const url = `${base}/p/${encodeURIComponent(event.slug)}?key=${encodeURIComponent(presenterKey(adminKey, event.slug))}`;

  if (!copyToClipboard(url)) {
    fatal("Panoya kopyalanamadı. Bilgisayarda 'clip' komutu çalışmıyor olabilir.");
  }

  console.log(ok(`Projeksiyon linki PANOYA KOPYALANDI (${event.title}).`));
  console.log(`   WhatsApp'ta mesaj kutusuna ${c.bold("Ctrl+V")} ile yapıştır.`);
  console.log("");
  console.log(`   Hocaya not: Linki etkinlik bilgisayarında aç, ${c.bold("F11")} ile tam ekran yap ve açık bırak.`);
  console.log("   QR, form açılış saatinde kendiliğinden belirir, kapanışta kaybolur.");
  console.log("");
  console.log("   Link açılınca adres çubuğunda anahtar görünmez; sayfa yenilense de çalışır.");
  console.log("");
  console.log(
    warn(
      event.slug === "demo"
        ? "Bu link SADECE demo etkinliğini açar; gerçek etkinliğin QR'ına ulaşamaz. Core team'e test için gönderebilirsin."
        : "Bu link bu etkinliğin canlı QR'ını açar: sadece projeksiyonu açacak kişiye gönder, gruplara atma."
    )
  );
}

main();
