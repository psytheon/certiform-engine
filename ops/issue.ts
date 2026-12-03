import { parseArgs } from "node:util";
import { findByCode } from "@/server/admin-db";
import { findSubmission, getCertificateBySubmission } from "@/server/db";
import { processSubmissionDeferred } from "@/server/pipeline";
import { DEFAULT_EVENT_SLUG, loadServerEnv, requireEvent } from "./_env";
import { c, fail, fatal, heading, ok, warn } from "./_ui";

function isBasicEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function main(): Promise<void> {
  let slug = DEFAULT_EVENT_SLUG;
  let fullName = "";
  let email = "";
  let yes = false;

  try {
    const { values } = parseArgs({
      options: {
        event: { type: "string", default: DEFAULT_EVENT_SLUG },
        name: { type: "string" },
        email: { type: "string" },
        yes: { type: "boolean", default: false },
      },
      allowPositionals: false,
    });
    slug = values.event ?? DEFAULT_EVENT_SLUG;
    fullName = (values.name ?? "").trim();
    email = (values.email ?? "").trim().toLowerCase();
    yes = values.yes ?? false;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!fullName || !email) {
    fatal(
      'Eksik parametre. Kullanım: npm run ops:issue -- --name "Ad Soyad" --email kisi@ornek.com --yes'
    );
  }
  if (!isBasicEmail(email)) {
    fatal(`Geçersiz e-posta adresi: "${email}"`);
  }

  const env = loadServerEnv();
  const event = requireEvent(slug);
  const baseUrl = env.PUBLIC_BASE_URL.replace(/\/+$/, "");

  console.log(heading(`Manuel Sertifika Düzenleme — ${event.slug}`));
  console.log(`  Etkinlik : ${event.title}`);
  console.log(`  Ad Soyad : ${c.bold(fullName)}`);
  console.log(`  E-posta  : ${email}`);

  if (!yes) {
    const existing = await findSubmission(event.slug, email);
    if (existing) {
      const existingCert = await getCertificateBySubmission(existing.id);
      console.log("");
      console.log(
        warn(
          "Bu e-posta adresiyle zaten kayıt mevcut! Yeni sertifika oluşturulmayacak."
        )
      );
      if (existingCert) {
        console.log(`  Mevcut Kod : ${c.bold(existingCert.code)}`);
        console.log(
          `  İndirme    : ${baseUrl}/api/cert/${encodeURIComponent(existingCert.code)}`
        );
      }
      process.exit(0);
    }

    console.log("");
    console.log(
      warn(
        "Deneme modu (dry-run): Kayıt oluşturulmadı ve e-posta gönderilmedi. Uygulamak için `--yes` ekleyin."
      )
    );
    process.exit(0);
  }

  const { result, deferred } = await processSubmissionDeferred(event, {
    fullName,
    email,
    wantsMembership: false,
    kvkkConsent: true,
    _manual: true,
  });

  if (!result.ok) {
    fatal(`Sertifika oluşturulamadı: ${result.error}`);
  }

  if (result.duplicate) {
    console.log("");
    console.log(
      warn("Bu e-posta adresiyle daha önce kayıt yapılmış — mevcut sertifika:")
    );
    if (result.certificateCode) {
      console.log(`  Sertifika Kodu : ${c.bold(result.certificateCode)}`);
      console.log(
        `  İndirme Linki  : ${baseUrl}/api/cert/${encodeURIComponent(result.certificateCode)}`
      );
    }
    process.exit(0);
  }

  console.log(ok("Başvuru ve sertifika veritabanına kaydedildi. E-posta gönderiliyor..."));
  await deferred();

  const code = result.certificateCode;
  if (code) {
    const record = await findByCode(code);
    if (record?.certificate.email_status === "sent") {
      console.log(ok(`E-posta gönderildi (${email}).`));
    } else if (record?.certificate.email_status === "failed") {
      console.log(
        fail(
          `Sertifika oluşturuldu ancak e-posta gönderilemedi: ${record.certificate.email_error ?? "bilinmeyen hata"}`
        )
      );
    }

    console.log("");
    console.log(`  Sertifika Kodu : ${c.bold(code)}`);
    console.log(
      `  İndirme Linki  : ${baseUrl}/api/cert/${encodeURIComponent(code)}`
    );
  }

  process.exit(0);
}

main().catch((err) => {
  fatal(`Manuel sertifika hatası: ${err instanceof Error ? err.message : String(err)}`);
});
