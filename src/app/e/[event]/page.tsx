import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { EventForm } from "@/components/EventForm";
import { EventHeader } from "@/components/EventHeader";
import { sessionCookieName, verifySession, windowState } from "@/core/gate";
import { getEnv } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";

export const metadata: Metadata = {
  title: "Katılım Formu",
  robots: {
    index: false,
    follow: false,
  },
};

interface EventPageProps {
  params: Promise<{ event: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function formatOpenDateTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone,
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

async function loadEventAccessState(slug: string) {
  const live = await getLiveEvent(slug);
  if (!live) {
    return null;
  }

  const { event, skipTurnstile } = live;
  const nowMs = Date.now();
  const state = windowState(event, nowMs);

  let sessionExpiresAt: number | undefined;
  let hasValidSession = !event.gate.rotatingQr;

  if (state === "open" && event.gate.rotatingQr) {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(sessionCookieName(event.slug))?.value;
    if (rawCookie) {
      try {
        const env = getEnv();
        const session = verifySession(
          env.SESSION_SECRET,
          rawCookie,
          event.slug,
          nowMs
        );
        if (session) {
          hasValidSession = true;
          sessionExpiresAt = session.exp;
        }
      } catch {
        hasValidSession = false;
      }
    }
  }

  return {
    event,
    skipTurnstile,
    state,
    hasValidSession,
    sessionExpiresAt,
  };
}

async function EventPageContent({ params, searchParams }: EventPageProps) {
  await connection();
  const { event: slug } = await params;
  const sp = await searchParams;
  const expired = sp.expired === "1";

  const access = await loadEventAccessState(slug);
  if (!access) {
    notFound();
  }

  const { event, skipTurnstile, state, hasValidSession, sessionExpiresAt } = access;

  if (state === "before") {
    const formattedOpen = formatOpenDateTime(
      event.window.opensAt,
      event.timezone
    );
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:py-14">
        <EventHeader event={event} />
        <div className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-xl text-amber-700">
            ⏳
          </div>
          <h2 className="mt-4 font-serif text-xl font-bold text-[#0B1F4B]">
            Form henüz açılmadı
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#0B1F4B]/75">
            Form <strong>{formattedOpen}</strong> tarihinde açılacak.
          </p>
        </div>
      </main>
    );
  }

  if (state === "after") {
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:py-14">
        <EventHeader event={event} />
        <div className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#0B1F4B]/10 text-xl text-[#0B1F4B]">
            🔒
          </div>
          <h2 className="mt-4 font-serif text-xl font-bold text-[#0B1F4B]">
            Form kapandı
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#0B1F4B]/75">
            Bu etkinlik için katılım ve sertifika başvuruları sona erdi.
          </p>
        </div>
      </main>
    );
  }

  // Window is open — verify rotating QR session if configured
  if (!hasValidSession) {
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10 sm:py-14">
        <EventHeader event={event} />
        <div className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8692E]/15 text-xl text-[#E8692E]">
            📱
          </div>
          <h2 className="mt-4 font-serif text-xl font-bold text-[#0B1F4B]">
            QR Kod Gerekli
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#0B1F4B]/80">
            Bu formu doldurmak için etkinlikte ekrandaki QR kodu okutman
            gerekiyor.
          </p>
          {expired ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
            >
              QR kodunun süresi dolmuş, ekrandaki güncel QR&rsquo;ı tekrar okut.
            </div>
          ) : null}
        </div>
      </main>
    );
  }

  const turnstileSiteKey = skipTurnstile
    ? undefined
    : process.env.TURNSTILE_SITE_KEY?.trim() || undefined;
  const needsVerbalCode = Boolean(event.gate.verbalCode?.enabled);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:py-12">
      <EventHeader event={event} />
      <EventForm
        event={event}
        needsVerbalCode={needsVerbalCode}
        turnstileSiteKey={turnstileSiteKey}
        sessionExpiresAt={sessionExpiresAt}
      />
    </main>
  );
}

export default function EventPage({ params, searchParams }: EventPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12 text-center text-sm text-[#0B1F4B]/70">
          Form yükleniyor…
        </main>
      }
    >
      <EventPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
