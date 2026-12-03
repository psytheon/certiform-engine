import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getEvent } from "@/app/_lib/events";
import { CERT_CODE_REGEX } from "@/app/_lib/security";
import { getCertificateByCode } from "@/server/db";
import { formatDateLine } from "@/server/pipeline";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = {
  title: "Sertifika Doğrulama",
  robots: {
    index: false,
    follow: false,
  },
};

interface VerifyPageProps {
  params: Promise<{ code: string }>;
}

function formatIssuedDate(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone,
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(date);
}

async function VerifyContent({ params }: VerifyPageProps) {
  await connection();
  const { code: rawCode } = await params;
  const code = rawCode.trim().toUpperCase();

  let certificate = null;
  if (CERT_CODE_REGEX.test(code)) {
    try {
      certificate = await getCertificateByCode(code);
    } catch {
      certificate = null;
    }
  }

  if (!certificate) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-14 text-center">
        <div className="w-full rounded-2xl border border-[#0B1F4B]/10 bg-white p-8 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-2xl font-bold text-rose-700">
            ✕
          </div>
          <h1 className="mt-4 font-serif text-2xl font-bold text-[#0B1F4B]">
            Sertifika bulunamadı
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#0B1F4B]/70">
            Bu doğrulama koduna ait geçerli bir katılım sertifikası kaydı
            bulunamadı.
          </p>
        </div>
      </main>
    );
  }

  const event = getEvent(certificate.event_slug);
  const eventTitle = event?.title ?? certificate.event_slug;
  const dateLine = event ? formatDateLine(event) : null;
  const issuedDate = formatIssuedDate(
    certificate.issued_at,
    event?.timezone ?? "Europe/Istanbul"
  );

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-12">
      <div className="w-full rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 text-center shadow-sm sm:p-9">
        <span className="inline-flex items-center rounded-full bg-[#0B1F4B] px-3 py-1 text-xs font-bold tracking-wider text-[#FBFAF7]">
          {siteConfig.shortName}
        </span>

        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800">
          ✓ Bu sertifika geçerlidir
        </div>

        <div className="mt-6 rounded-2xl border-2 border-[#0B1F4B]/12 bg-[#FBFAF7] px-5 py-6">
          <p className="text-xs font-semibold tracking-wider text-[#0B1F4B]/60 uppercase">
            Katılımcı
          </p>
          <h1 className="mt-2 break-words font-serif text-3xl font-bold text-[#0B1F4B] sm:text-4xl">
            {certificate.full_name}
          </h1>

          <div className="my-5 border-t border-[#E8692E]/35" />

          <p className="text-xs font-semibold tracking-wider text-[#0B1F4B]/60 uppercase">
            Etkinlik
          </p>
          <p className="mt-1.5 text-base font-semibold text-[#0B1F4B] sm:text-lg">
            {eventTitle}
          </p>

          {dateLine ? (
            <p className="mt-2 text-sm text-[#0B1F4B]/75">{dateLine}</p>
          ) : null}
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-[#0B1F4B]/10 bg-[#FBFAF7]/60 px-4 py-3">
            <dt className="text-xs font-medium text-[#0B1F4B]/60">
              Düzenlenme Tarihi
            </dt>
            <dd className="mt-0.5 font-semibold text-[#0B1F4B]">{issuedDate}</dd>
          </div>
          <div className="rounded-xl border border-[#0B1F4B]/10 bg-[#FBFAF7]/60 px-4 py-3">
            <dt className="text-xs font-medium text-[#0B1F4B]/60">
              Doğrulama Kodu
            </dt>
            <dd className="mt-0.5 font-mono font-semibold tracking-wider text-[#0B1F4B]">
              {certificate.code}
            </dd>
          </div>
        </dl>

        <p className="mt-6 text-xs text-[#0B1F4B]/60">{siteConfig.orgName}</p>
      </div>
    </main>
  );
}

export default function VerifyPage({ params }: VerifyPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-4 py-14 text-sm text-[#0B1F4B]/70">
          Sertifika doğrulanıyor…
        </main>
      }
    >
      <VerifyContent params={params} />
    </Suspense>
  );
}
