import { parseArgs } from "node:util";
import { renderCertificate } from "@/core/certificate/render";
import type { EventConfig } from "@/core/config/schema";
import { findByCode, listSubmissions } from "@/server/admin-db";
import { setEmailStatus } from "@/server/db";
import { sendCertificateEmail } from "@/server/mail";
import { buildVerifyUrl, formatDateLine } from "@/server/pipeline";
import { DEFAULT_EVENT_SLUG, loadServerEnv, requireEvent } from "./_env";
import { c, fail, fatal, heading, ok, warn } from "./_ui";

function getCertificateTemplate(event: EventConfig): string {
  const certAction = event.actions.find((a) => a.type === "certificate");
  return certAction && certAction.type === "certificate"
    ? certAction.template
    : "default";
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message.slice(0, 500);
  }
  return String(err).slice(0, 500);
}

async function resendOne(params: {
  event: EventConfig;
  code: string;
  fullName: string;
  email: string;
}): Promise<boolean> {
  const template = getCertificateTemplate(params.event);
  const verifyUrl = buildVerifyUrl(params.code);

  try {
    const pdf = await renderCertificate(template, {
      fullName: params.fullName,
      eventTitle: params.event.title,
      dateLine: formatDateLine(params.event),
      speaker: params.event.speaker,
      code: params.code,
      verifyUrl,
    });

    await sendCertificateEmail({
      to: params.email,
      fullName: params.fullName,
      event: params.event,
      code: params.code,
      verifyUrl,
      pdf,
    });

    await setEmailStatus(params.code, "sent");
    console.log(
      ok(`Gönderildi: ${params.code} -> ${params.fullName} <${params.email}>`)
    );
    return true;
  } catch (err) {
    const msg = errorMessage(err);
    console.error(
      fail(
        `Gönderilemedi: ${params.code} -> ${params.fullName} <${params.email}> (${msg})`
      )
    );
    try {
      await setEmailStatus(params.code, "failed", msg);
    } catch {
      // Durum kaydı başarısız olsa da diğer gönderimlere devam et
    }
    return false;
  }
}

async function main(): Promise<void> {
  let slug = DEFAULT_EVENT_SLUG;
  let code: string | undefined;
  let allPending = false;
  let yes = false;

  try {
    const { values } = parseArgs({
      options: {
        event: { type: "string", default: DEFAULT_EVENT_SLUG },
        code: { type: "string" },
        "all-pending": { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
      },
      allowPositionals: false,
    });
    slug = values.event ?? DEFAULT_EVENT_SLUG;
    code = values.code?.trim();
    allPending = values["all-pending"] ?? false;
    yes = values.yes ?? false;
  } catch (err) {
    fatal(`Geçersiz argüman: ${err instanceof Error ? err.message : String(err)}`);
  }

  loadServerEnv();

  // Tekil yeniden gönderim (--code X)
  if (code) {
    console.log(heading(`Tekil E-posta Yeniden Gönderimi — ${code.toUpperCase()}`));
    const found = await findByCode(code);
    if (!found) {
      fatal(`Sertifika bulunamadı: ${code}`);
    }

    const event = requireEvent(found.certificate.event_slug);
    const success = await resendOne({
      event,
      code: found.certificate.code,
      fullName: found.certificate.full_name,
      email: found.submission.email,
    });
    process.exit(success ? 0 : 1);
  }

  // Toplu yeniden gönderim (failed, veya --all-pending ile pending dahil)
  const event = requireEvent(slug);
  console.log(
    heading(
      `Toplu E-posta Yeniden Gönderimi — ${event.slug}${allPending ? " (failed + pending)" : " (failed)"}`
    )
  );

  const submissions = await listSubmissions(event.slug);
  const targets = submissions.filter(
    (row) =>
      row.code !== null &&
      (row.email_status === "failed" ||
        (allPending && row.email_status === "pending"))
  );

  if (targets.length === 0) {
    console.log(ok("Yeniden gönderilecek sertifika bulunamadı."));
    process.exit(0);
  }

  console.log(`  Hedef sayısı: ${c.bold(String(targets.length))}`);
  for (const row of targets) {
    console.log(
      `  - ${row.code} | ${row.full_name} <${row.email}> [${row.email_status}]`
    );
  }

  if (!yes) {
    console.log("");
    console.log(
      warn(
        "Deneme modu (dry-run): Hiçbir e-posta gönderilmedi. Gerçekten göndermek için `--yes` ekleyin."
      )
    );
    process.exit(0);
  }

  console.log("");
  let sentCount = 0;
  let failedCount = 0;

  for (const row of targets) {
    if (!row.code) continue;
    const success = await resendOne({
      event,
      code: row.code,
      fullName: row.full_name,
      email: row.email,
    });
    if (success) {
      sentCount += 1;
    } else {
      failedCount += 1;
    }
  }

  console.log("");
  if (failedCount === 0) {
    console.log(ok(`Tamamlandı: ${sentCount} e-posta başarıyla gönderildi.`));
    process.exit(0);
  } else {
    console.log(
      warn(
        `Tamamlandı: ${sentCount} gönderildi, ${failedCount} başarısız oldu.`
      )
    );
    process.exit(1);
  }
}

main().catch((err) => {
  fatal(`Yeniden gönderim hatası: ${err instanceof Error ? err.message : String(err)}`);
});
