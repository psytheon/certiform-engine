import { parseArgs } from "node:util";
import nodemailer from "nodemailer";
import { presenterKey } from "@/app/_lib/security";
import { makeToken, windowState } from "@/core/gate";
import { getOverride } from "@/server/admin-db";
import { getSupabaseClient } from "@/server/db";
import { getVerbalHash } from "@/server/env";
import { DEFAULT_EVENT_SLUG, loadServerEnv, requireEvent } from "./_env";
import {
  c,
  fail,
  fatal,
  formatIstanbulDateTime,
  hasActiveOverride,
  heading,
  ok,
  printOverrideTable,
  warn,
} from "./_ui";

const FETCH_TIMEOUT_MS = 10_000;

function windowStateLabel(state: "before" | "open" | "after"): string {
  switch (state) {
    case "before":
      return "HENÜZ AÇILMADI (before)";
    case "open":
      return "AÇIK (open)";
    case "after":
      return "KAPANDI (after)";
  }
}

async function fetchStatus(
  url: string,
  headers?: Record<string, string>
): Promise<{ status: number; bodyText: string }> {
  const res = await fetch(url, {
    method: "GET",
    headers,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const bodyText = await res.text();
  return { status: res.status, bodyText };
}

async function main(): Promise<void> {
  let slug = DEFAULT_EVENT_SLUG;
  try {
    const { values } = parseArgs({
      options: {
        event: { type: "string", default: DEFAULT_EVENT_SLUG },
      },
      allowPositionals: false,
    });
    slug = values.event ?? DEFAULT_EVENT_SLUG;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  console.log(heading(`Etkinlik Öncesi Sistem Kontrolü — ${slug}`));

  const problems: string[] = [];
  const warnings: string[] = [];

  // 1. Ortam değişkenleri
  const env = loadServerEnv();
  console.log(ok("Gerekli ortam değişkenleri (.env.local) mevcut ve geçerli."));

  // 2. Etkinlik tanımı + pencere durumu
  const event = requireEvent(slug);
  const nowMs = Date.now();
  const state = windowState(event, nowMs);
  console.log(
    ok(
      `Etkinlik bulundu: ${event.title}`
    )
  );
  console.log(
    `   Pencere durumu: ${c.bold(windowStateLabel(state))} | Açılış: ${formatIstanbulDateTime(event.window.opensAt)} | Kapanış: ${formatIstanbulDateTime(event.window.closesAt)} (İstanbul)`
  );

  const baseUrl = env.PUBLIC_BASE_URL.replace(/\/+$/, "");

  // 3. Ana sayfa erişilebilirlik
  try {
    const homeRes = await fetchStatus(`${baseUrl}/`);
    if (homeRes.status === 200) {
      console.log(ok(`PUBLIC_BASE_URL erişilebilir (GET ${baseUrl}/ -> 200).`));
    } else {
      const msg = `GET ${baseUrl}/ beklenmeyen yanıt döndü: HTTP ${homeRes.status}`;
      console.log(fail(msg));
      problems.push(msg);
    }
  } catch (err) {
    const msg = `PUBLIC_BASE_URL erişilemiyor (${baseUrl}): ${err instanceof Error ? err.message : String(err)}`;
    console.log(fail(msg));
    problems.push(msg);
  }

  // 4. Etkinlik sayfası (/e/<slug>)
  try {
    const eventRes = await fetchStatus(
      `${baseUrl}/e/${encodeURIComponent(slug)}`
    );
    if (eventRes.status === 200) {
      console.log(
        ok(`Etkinlik sayfası erişilebilir (GET /e/${slug} -> 200).`)
      );
    } else {
      const msg = `GET /e/${slug} beklenmeyen yanıt döndü: HTTP ${eventRes.status}`;
      console.log(fail(msg));
      problems.push(msg);
    }
  } catch (err) {
    const msg = `GET /e/${slug} erişilemiyor: ${err instanceof Error ? err.message : String(err)}`;
    console.log(fail(msg));
    problems.push(msg);
  }

  // 5. Presenter token endpoint (ADMIN_KEY + QR_SECRET uyumu)
  try {
    const tokenRes = await fetchStatus(
      `${baseUrl}/api/present/${encodeURIComponent(slug)}/token`,
      { "x-presenter-key": presenterKey(env.ADMIN_KEY, slug) }
    );
    if (tokenRes.status === 200) {
      let qrVerified = true;
      let qrMismatchMsg = "";
      try {
        const parsed = JSON.parse(tokenRes.bodyText) as {
          token?: string | null;
        };
        if (event.gate.rotatingQr && typeof parsed.token === "string") {
          const dotIdx = parsed.token.indexOf(".");
          const slot = Number(parsed.token.slice(0, dotIdx));
          if (Number.isSafeInteger(slot) && slot >= 0) {
            const expected = makeToken(env.QR_SECRET, slug, slot);
            if (expected !== parsed.token) {
              qrVerified = false;
              qrMismatchMsg =
                "Canlı sunucunun QR_SECRET değeri yerel .env.local ile eşleşmiyor!";
            }
          }
        }
      } catch {
        // JSON ayrıştırma hatası 200 durumunda kritik değil
      }

      if (qrVerified) {
        console.log(
          ok(
            "Sunucu API doğrulaması başarılı (GET /api/present/.../token -> 200; ADMIN_KEY ve QR_SECRET canlı ortamla uyumlu)."
          )
        );
      } else {
        console.log(warn(qrMismatchMsg));
        warnings.push(qrMismatchMsg);
      }
    } else if (tokenRes.status === 401) {
      const msg =
        "GET /api/present/.../token -> 401: Yerel ADMIN_KEY canlı ortamdaki (Vercel) ADMIN_KEY ile eşleşmiyor!";
      console.log(warn(msg));
      warnings.push(msg);
    } else {
      const msg = `GET /api/present/${slug}/token beklenmeyen yanıt döndü: HTTP ${tokenRes.status}`;
      console.log(fail(msg));
      problems.push(msg);
    }
  } catch (err) {
    const msg = `Presenter token endpointine erişilemiyor: ${err instanceof Error ? err.message : String(err)}`;
    console.log(fail(msg));
    problems.push(msg);
  }

  // 6. Supabase erişilebilirlik
  try {
    const client = getSupabaseClient();
    const { count, error } = await client
      .from("submissions")
      .select("id", { count: "exact", head: true });
    if (error) {
      const msg = `Supabase sorgu hatası: ${error.message}`;
      console.log(fail(msg));
      problems.push(msg);
    } else {
      console.log(
        ok(`Supabase erişilebilir (submissions tablosu toplam kayıt: ${count ?? 0}).`)
      );
    }
  } catch (err) {
    const msg = `Supabase bağlantısı başarısız: ${err instanceof Error ? err.message : String(err)}`;
    console.log(fail(msg));
    problems.push(msg);
  }

  // 7. event_overrides durumu
  try {
    const overrideRow = await getOverride(slug);
    if (hasActiveOverride(overrideRow)) {
      const msg = `UYARI: "${slug}" için AKTİF acil durum override ayarı var!`;
      console.log(warn(msg));
      printOverrideTable(slug, overrideRow);
      warnings.push(msg);
    } else {
      console.log(
        ok("event_overrides tablosu erişilebilir ve aktif acil durum ayarı yok.")
      );
    }
  } catch (err) {
    const msg = `event_overrides okunamadı (migration henüz uygulanmamış olabilir): ${err instanceof Error ? err.message : String(err)}`;
    console.log(warn(msg));
    warnings.push(msg);
  }

  // 8. Gmail SMTP doğrulaması (mail göndermez)
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: env.GMAIL_USER,
      pass: env.GMAIL_APP_PASSWORD,
    },
  });
  try {
    await transporter.verify();
    console.log(ok(`Gmail SMTP girişi doğrulandı (${env.GMAIL_USER}).`));
  } catch (err) {
    const msg = `Gmail SMTP girişi başarısız: ${err instanceof Error ? err.message : String(err)}`;
    console.log(fail(msg));
    problems.push(msg);
  } finally {
    transporter.close();
  }

  // 9. Sözlü kod özeti kontrolü
  const verbalHash = getVerbalHash(slug);
  if (verbalHash) {
    console.log(ok(`VERBAL_CODE_HASH (${slug}) tanımlı.`));
  } else if (event.gate.verbalCode?.enabled) {
    const msg = `VERBAL_CODE_HASH (${slug}) eksik ancak etkinlikte sözlü kod kapısı açık!`;
    console.log(fail(msg));
    problems.push(msg);
  } else {
    console.log(ok(`Sözlü kod bu etkinlikte devre dışı (hash gerekmiyor).`));
  }

  // 10. CERTIFORM_DEMO hatırlatması
  console.log(
    warn(
      "Hatırlatma: Vercel ortam değişkenlerinden CERTIFORM_DEMO'nun silindiğini ve Redeploy yapıldığını kontrol edin (bu script Vercel panelini okuyamaz)."
    )
  );

  // Özet
  console.log("");
  if (problems.length === 0 && warnings.length === 0) {
    console.log(ok("HER ŞEY HAZIR"));
    process.exit(0);
  }

  if (problems.length === 0) {
    console.log(
      warn(`Kritik hata yok, ancak ${warnings.length} uyarı var — yukarıyı kontrol edin.`)
    );
    process.exit(0);
  }

  console.log(fail(`${problems.length} sorun tespit edildi:`));
  for (const p of problems) {
    console.log(`   - ${p}`);
  }
  process.exit(1);
}

main().catch((err) => {
  fatal(`Beklenmeyen hata: ${err instanceof Error ? err.message : String(err)}`);
});
