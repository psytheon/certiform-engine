import { parseArgs } from "node:util";
import { renderCertificate } from "@/core/certificate/render";
import { findByCode, updateName } from "@/server/admin-db";
import { setEmailStatus } from "@/server/db";
import { sendCertificateEmail } from "@/server/mail";
import { buildVerifyUrl, formatDateLine } from "@/server/pipeline";
import { loadServerEnv, requireEvent } from "./_env";
import { c, fail, fatal, heading, ok, warn } from "./_ui";

async function main(): Promise<void> {
  let code = "";
  let newName = "";
  let resend = false;
  let yes = false;

  try {
    const { values } = parseArgs({
      options: {
        code: { type: "string" },
        name: { type: "string" },
        resend: { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
      },
      allowPositionals: false,
    });
    code = (values.code ?? "").trim().toUpperCase();
    newName = (values.name ?? "").trim();
    resend = values.resend ?? false;
    yes = values.yes ?? false;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!code || !newName) {
    fatal(
      'Eksik parametre. Kullanım: npm run ops:fix-name -- --code KOD --name "Doğru Ad Soyad" [--resend] --yes'
    );
  }

  loadServerEnv();

  const found = await findByCode(code);
  if (!found) {
    fatal(`Sertifika bulunamadı: ${code}`);
  }

  console.log(heading(`İsim Düzeltme — ${found.certificate.code}`));
  console.log(`  Etkinlik : ${found.certificate.event_slug}`);
  console.log(`  E-posta  : ${found.submission.email}`);
  console.log(`  Eski Ad  : ${c.dim(found.certificate.full_name)}`);
  console.log(`  Yeni Ad  : ${c.bold(newName)}`);
  console.log(`  E-posta  : ${resend ? "Düzeltilmiş PDF yeniden gönderilecek" : "Gönderilmeyecek (--resend eklenmedi)"}`);

  if (!yes) {
    console.log("");
    console.log(
      warn(
        "Deneme modu (dry-run): Değişiklik yapılmadı. Uygulamak için `--yes` ekleyin."
      )
    );
    process.exit(0);
  }

  const updated = await updateName(found.certificate.code, newName);
  if (!updated) {
    fatal(`Güncelleme sırasında kayıt bulunamadı: ${found.certificate.code}`);
  }

  console.log(
    ok(
      `Veritabanı güncellendi (certificates, submissions ve answers.fullName -> "${updated.certificate.full_name}").`
    )
  );

  if (resend) {
    const event = requireEvent(updated.certificate.event_slug);
    const certAction = event.actions.find((a) => a.type === "certificate");
    const template =
      certAction && certAction.type === "certificate"
        ? certAction.template
        : "default";
    const verifyUrl = buildVerifyUrl(updated.certificate.code);

    try {
      const pdf = await renderCertificate(template, {
        fullName: updated.certificate.full_name,
        eventTitle: event.title,
        dateLine: formatDateLine(event),
        speaker: event.speaker,
        code: updated.certificate.code,
        verifyUrl,
      });

      await sendCertificateEmail({
        to: updated.submission.email,
        fullName: updated.certificate.full_name,
        event,
        code: updated.certificate.code,
        verifyUrl,
        pdf,
      });

      await setEmailStatus(updated.certificate.code, "sent");
      console.log(
        ok(`Düzeltilmiş sertifika e-postası gönderildi: ${updated.submission.email}`)
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message.slice(0, 500)
          : String(err).slice(0, 500);
      await setEmailStatus(updated.certificate.code, "failed", msg).catch(
        () => {}
      );
      console.error(fail(`E-posta yeniden gönderilemedi: ${msg}`));
      process.exit(1);
    }
  }

  process.exit(0);
}

main().catch((err) => {
  fatal(`İsim düzeltme hatası: ${err instanceof Error ? err.message : String(err)}`);
});
