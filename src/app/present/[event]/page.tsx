import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isValidPresenterKey, presenterCookieName } from "@/app/_lib/security";
import { PresentScreen } from "@/components/PresentScreen";
import { getEnv } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";

export const metadata: Metadata = {
  title: "Sunum Ekranı",
  robots: {
    index: false,
    follow: false,
  },
};

interface PresentPageProps {
  params: Promise<{ event: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function NotFoundCard() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-16 text-center">
      <div className="w-full rounded-2xl border border-[#0B1F4B]/10 bg-white p-8 shadow-sm">
        <p className="text-sm font-bold tracking-widest text-[#E8692E] uppercase">404</p>
        <h1 className="mt-2 font-serif text-2xl font-bold text-[#0B1F4B]">
          Sayfa bulunamadı
        </h1>
        <p className="mt-3 text-sm text-[#0B1F4B]/70">
          Aradığın sayfa mevcut değil veya erişim yetkin bulunmuyor.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0B1F4B] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#0B1F4B]/90"
        >
          Ana sayfaya dön
        </Link>
      </div>
    </main>
  );
}

async function PresentView({ params, searchParams }: PresentPageProps) {
  await connection();
  const { event: slug } = await params;
  const sp = await searchParams;
  const keyParam = typeof sp.key === "string" ? sp.key : "";

  // A key in the URL is moved into a cookie by /p/<event>, which then comes back
  // here without it, so the key never stays in the projected address bar.
  if (keyParam) {
    redirect(`/p/${encodeURIComponent(slug)}?key=${encodeURIComponent(keyParam)}`);
  }

  const live = await getLiveEvent(slug);
  if (!live) {
    return <NotFoundCard />;
  }
  const { event } = live;
  const override = live.override ?? null;

  let env: ReturnType<typeof getEnv>;
  try {
    env = getEnv();
  } catch {
    return <NotFoundCard />;
  }

  const cookieStore = await cookies();
  const presenterCookie = cookieStore.get(presenterCookieName(event.slug))?.value;
  if (!isValidPresenterKey(presenterCookie, env.ADMIN_KEY, event.slug)) {
    return <NotFoundCard />;
  }

  const seriesLine = event.series
    ? `${event.series.name.toLocaleUpperCase("tr-TR")} · ETKİNLİK ${event.series.index}`
    : undefined;

  return (
    <PresentScreen
      slug={event.slug}
      title={event.title}
      seriesLine={seriesLine}
      publicBaseUrl={env.PUBLIC_BASE_URL}
      hasRotatingQr={Boolean(event.gate.rotatingQr)}
      initialPeriodSec={event.gate.rotatingQr?.periodSec ?? 30}
      overrideFlags={{
        windowMode: override?.windowMode ?? "auto",
        disableQr: override?.disableQr ?? false,
        disableVerbalCode: override?.disableVerbalCode ?? false,
        disableTurnstile: override?.disableTurnstile ?? false,
      }}
    />
  );
}

export default function PresentPage({ params, searchParams }: PresentPageProps) {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F4B] text-[#FBFAF7]">
          <p className="text-lg font-medium">Yükleniyor…</p>
        </div>
      }
    >
      <PresentView params={params} searchParams={searchParams} />
    </Suspense>
  );
}
