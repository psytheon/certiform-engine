import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getEvent } from "@/app/_lib/events";
import { CERT_CODE_REGEX } from "@/app/_lib/security";
import { EventHeader } from "@/components/EventHeader";
import { getCertificateByCode } from "@/server/db";
import { formatDateLine } from "@/server/pipeline";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = {
  title: "Teşekkürler",
  robots: {
    index: false,
    follow: false,
  },
};

interface DonePageProps {
  params: Promise<{ event: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function DoneContent({ params, searchParams }: DonePageProps) {
  await connection();
  const { event: slug } = await params;
  const sp = await searchParams;

  const event = getEvent(slug);
  if (!event) {
    notFound();
  }

  const isDuplicate = sp.d === "1";

  // SECURITY: On duplicate submissions never display or link any certificate code.
  if (isDuplicate) {
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:py-14">
        <EventHeader event={event} />
        <div className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#0B1F4B]/10 text-2xl font-bold text-[#0B1F4B]">
            ✓
          </div>
          <h2 className="mt-4 font-serif text-2xl font-bold text-[#0B1F4B] sm:text-3xl">
            Teşekkürler!
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#0B1F4B]/80">
            Bu e-posta adresiyle bu etkinlik için daha önce form doldurulmuş.
            Sertifikan o sırada e-posta adresine gönderildi.
          </p>
        </div>
      </main>
    );
  }

  const rawCode = typeof sp.c === "string" ? sp.c.trim().toUpperCase() : "";
  let certificate = null;

  if (CERT_CODE_REGEX.test(rawCode)) {
    try {
      const found = await getCertificateByCode(rawCode);
      if (found && found.event_slug === event.slug) {
        certificate = found;
      }
    } catch {
      certificate = null;
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:py-14">
      <EventHeader event={event} />

      <div className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl font-bold text-emerald-700">
          ✓
        </div>
        <h2 className="mt-4 font-serif text-2xl font-bold text-[#0B1F4B] sm:text-3xl">
          Teşekkürler!
        </h2>

        {certificate ? (
          <div className="mt-6 space-y-5">
            <div className="rounded-2xl border border-[#0B1F4B]/12 bg-[#FBFAF7] p-5">
              <p className="text-xs font-semibold tracking-wider text-[#0B1F4B]/60 uppercase">
                Katılım Sertifikası
              </p>
              <p className="mt-2 break-words font-serif text-2xl font-bold text-[#0B1F4B] sm:text-3xl">
                {certificate.full_name}
              </p>
              <p className="mt-2 text-xs font-medium text-[#0B1F4B]/65">
                {formatDateLine(event)}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <a
                href={`/api/cert/${encodeURIComponent(certificate.code)}`}
                download={`${siteConfig.certificateFilePrefix}-${certificate.code}.pdf`}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[#E8692E] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#d55b22]"
              >
                Sertifikayı İndir (PDF)
              </a>
              <Link
                href={`/v/${encodeURIComponent(certificate.code)}`}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#0B1F4B]/20 bg-white px-6 text-base font-semibold text-[#0B1F4B] transition-colors hover:bg-[#0B1F4B]/5"
              >
                Doğrulama Sayfası
              </Link>
            </div>

            <p className="text-xs leading-relaxed text-[#0B1F4B]/70">
              Sertifikan şu an geçerli, ayrıca onaylaman gerekmez. Doğrulama
              sayfası, sertifikanı görenlerin gerçekliğini kontrol etmesi içindir.
              Sertifikan e-posta adresine de gönderildi (spam klasörünü de kontrol
              et).
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-[#0B1F4B]/80">
            Katılımın başarıyla kaydedildi. İlgin ve katkın için teşekkür ederiz.
          </p>
        )}
      </div>
    </main>
  );
}

export default function DonePage({ params, searchParams }: DonePageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12 text-center text-sm text-[#0B1F4B]/70">
          Yükleniyor…
        </main>
      }
    >
      <DoneContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
