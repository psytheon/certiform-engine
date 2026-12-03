import { parseArgs } from "node:util";
import { deleteSubmissionByCode, findByCode } from "@/server/admin-db";
import { loadServerEnv } from "./_env";
import { c, fatal, formatIstanbulDateTime, heading, ok, warn } from "./_ui";

async function main(): Promise<void> {
  let code = "";
  let yes = false;

  try {
    const { values } = parseArgs({
      options: {
        code: { type: "string" },
        yes: { type: "boolean", default: false },
      },
      allowPositionals: false,
    });
    code = (values.code ?? "").trim().toUpperCase();
    yes = values.yes ?? false;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!code) {
    fatal("Eksik parametre. Kullanım: npm run ops:revoke -- --code KOD --yes");
  }

  loadServerEnv();

  const found = await findByCode(code);
  if (!found) {
    fatal(`Sertifika bulunamadı: ${code}`);
  }

  console.log(heading(`Sertifika İptali — ${found.certificate.code}`));
  console.log(`  Etkinlik        : ${found.certificate.event_slug}`);
  console.log(`  Ad Soyad        : ${c.bold(found.certificate.full_name)}`);
  console.log(`  E-posta         : ${found.submission.email}`);
  console.log(
    `  Kayıt Tarihi    : ${formatIstanbulDateTime(found.submission.created_at)}`
  );
  console.log(`  E-posta Durumu  : ${found.certificate.email_status}`);

  if (!yes) {
    console.log("");
    console.log(
      warn(
        "Deneme modu (dry-run): Kayıt silinmedi. Başvuruyu ve sertifikayı kalıcı olarak silmek için `--yes` ekleyin."
      )
    );
    process.exit(0);
  }

  const deleted = await deleteSubmissionByCode(found.certificate.code);
  if (!deleted) {
    fatal(`Kayıt silinemedi (bulunamadı): ${found.certificate.code}`);
  }

  console.log("");
  console.log(
    ok(
      `Başvuru ve sertifika (${found.certificate.code} — ${found.certificate.full_name}) kalıcı olarak silindi.`
    )
  );
}

main().catch((err) => {
  fatal(`İptal işlemi başarısız: ${err instanceof Error ? err.message : String(err)}`);
});
