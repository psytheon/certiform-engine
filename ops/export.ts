import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { listMembers, listSubmissions } from "@/server/admin-db";
import { buildCsv, type CsvValue } from "./_csv";
import { DEFAULT_EVENT_SLUG, loadServerEnv, requireEvent } from "./_env";
import {
  fatal,
  formatFileTimestamp,
  formatIstanbulDateTime,
  heading,
  ok,
  warn,
} from "./_ui";

const ATTENDEE_HEADERS = [
  "Tarih",
  "Ad Soyad",
  "E-posta",
  "Bölüm",
  "Sınıf",
  "Üye olmak istiyor",
  "Sertifika Kodu",
  "Mail Durumu",
  "Genel Puan",
  "İçerik Puanı",
  "Beğendi",
  "Geliştirilebilir",
  "Konu Önerisi",
] as const;

const MEMBER_HEADERS = [
  "Ad Soyad",
  "E-posta",
  "Öğrenci No",
  "Telefon",
  "Birimler",
  "Bölüm",
  "Sınıf",
  "Onay Tarihi",
] as const;

function asCell(value: unknown): CsvValue {
  if (
    value === null ||
    value === undefined ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  return String(value);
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

  loadServerEnv();
  const event = requireEvent(slug);

  console.log(heading(`CSV Dışa Aktarma — ${event.slug}`));

  const [submissions, members] = await Promise.all([
    listSubmissions(event.slug),
    listMembers(event.slug),
  ]);

  const attendeeRows: CsvValue[][] = submissions.map((row) => {
    const a = row.answers;
    return [
      formatIstanbulDateTime(row.created_at),
      row.full_name,
      row.email,
      asCell(a.department),
      asCell(a.year),
      asCell(a.wantsMembership),
      row.code ?? "",
      row.email_status ?? "",
      asCell(a.overall),
      asCell(a.content),
      asCell(a.liked),
      asCell(a.improve),
      asCell(a.topics),
    ];
  });

  const memberRows: CsvValue[][] = members.map((m) => [
    m.full_name,
    m.email,
    m.student_no ?? "",
    m.phone ?? "",
    m.units,
    m.department ?? "",
    m.year ?? "",
    formatIstanbulDateTime(m.consent_at),
  ]);

  const outDir = path.join(process.cwd(), "out");
  await mkdir(outDir, { recursive: true });

  const ts = formatFileTimestamp();
  const attendeesPath = path.join(
    outDir,
    `${event.slug}-katilimcilar-${ts}.csv`
  );
  const membersPath = path.join(outDir, `${event.slug}-uyeler-${ts}.csv`);

  await Promise.all([
    writeFile(attendeesPath, buildCsv(ATTENDEE_HEADERS, attendeeRows), "utf8"),
    writeFile(membersPath, buildCsv(MEMBER_HEADERS, memberRows), "utf8"),
  ]);

  console.log(
    ok(`Katılımcılar (${submissions.length} satır): ${attendeesPath}`)
  );
  console.log(ok(`Üyeler (${members.length} satır): ${membersPath}`));
  console.log(
    warn(
      "KVKK Hatırlatması: Bu dosyalar kişisel veri içerir. Yalnızca yetkili yönetimle paylaşın ve işiniz bitince silin."
    )
  );
}

main().catch((err) => {
  fatal(`Dışa aktarma başarısız: ${err instanceof Error ? err.message : String(err)}`);
});
