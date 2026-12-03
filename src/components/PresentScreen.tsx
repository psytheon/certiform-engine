"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { WindowState } from "@/core/gate/window";
import { siteConfig } from "@/site.config";

export interface PresentOverrideFlags {
  windowMode: "auto" | "open" | "closed";
  disableQr: boolean;
  disableVerbalCode: boolean;
  disableTurnstile: boolean;
}

export interface PresentScreenProps {
  slug: string;
  title: string;
  seriesLine?: string;
  publicBaseUrl: string;
  hasRotatingQr: boolean;
  initialPeriodSec: number;
  overrideFlags?: PresentOverrideFlags;
}

interface TokenResponse {
  token: string | null;
  periodSec: number;
  secondsLeft: number;
  windowState: WindowState;
  override?: PresentOverrideFlags | null;
}

const DEFAULT_OVERRIDE_FLAGS: PresentOverrideFlags = {
  windowMode: "auto",
  disableQr: false,
  disableVerbalCode: false,
  disableTurnstile: false,
};

export function PresentScreen({
  slug,
  title,
  seriesLine,
  publicBaseUrl,
  hasRotatingQr,
  initialPeriodSec,
  overrideFlags,
}: PresentScreenProps) {
  const [token, setToken] = useState<string | null>(null);
  const [periodSec, setPeriodSec] = useState<number>(initialPeriodSec);
  const [isRotatingQr, setIsRotatingQr] = useState<boolean>(hasRotatingQr);
  const [activeOverrides, setActiveOverrides] = useState<PresentOverrideFlags>(
    overrideFlags ?? DEFAULT_OVERRIDE_FLAGS
  );
  const [winState, setWinState] = useState<WindowState>("open");
  const [remainingMs, setRemainingMs] = useState<number>(initialPeriodSec * 1000);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [fetchError, setFetchError] = useState<boolean>(false);

  const slotEndAtRef = useRef<number>(0);
  const slotFetchTriggeredRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);

  const fetchToken = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const response = await fetch(
        `/api/present/${encodeURIComponent(slug)}/token`,
        {
          method: "GET",
          // The projector key travels in an httpOnly cookie set by /p/<event>.
          credentials: "same-origin",
          cache: "no-store",
        }
      );

      if (!response.ok) {
        setFetchError(true);
        return;
      }

      const data = (await response.json()) as TokenResponse;
      setFetchError(false);
      setToken(data.token);
      setWinState(data.windowState);
      setIsRotatingQr(data.periodSec > 0);

      if (data.override !== undefined) {
        setActiveOverrides(
          data.override
            ? {
                windowMode: data.override.windowMode,
                disableQr: data.override.disableQr,
                disableVerbalCode: data.override.disableVerbalCode,
                disableTurnstile: data.override.disableTurnstile,
              }
            : DEFAULT_OVERRIDE_FLAGS
        );
      }

      if (data.periodSec > 0) {
        setPeriodSec(data.periodSec);
        const targetEnd = Date.now() + Math.max(0, data.secondsLeft) * 1000;
        slotEndAtRef.current = targetEnd;
        slotFetchTriggeredRef.current = false;
        setRemainingMs(Math.max(0, data.secondsLeft) * 1000);
      }
    } catch {
      setFetchError(true);
    } finally {
      inFlightRef.current = false;
    }
  }, [slug]);

  // Poll immediately on mount and every 2 seconds
  useEffect(() => {
    const initialId = window.setTimeout(() => {
      void fetchToken();
    }, 0);
    const pollId = window.setInterval(() => {
      void fetchToken();
    }, 2000);

    return () => {
      window.clearTimeout(initialId);
      window.clearInterval(pollId);
    };
  }, [fetchToken]);

  // Smooth countdown bar and immediate refresh on slot change
  useEffect(() => {
    if (!isRotatingQr) return;

    const tickId = window.setInterval(() => {
      if (slotEndAtRef.current === 0) return;
      const left = Math.max(0, slotEndAtRef.current - Date.now());
      setRemainingMs(left);
      if (left === 0 && !slotFetchTriggeredRef.current) {
        slotFetchTriggeredRef.current = true;
        void fetchToken();
      }
    }, 100);

    return () => {
      window.clearInterval(tickId);
    };
  }, [isRotatingQr, fetchToken]);

  const normalizedBase = publicBaseUrl.replace(/\/+$/, "");
  const qrUrl = isRotatingQr
    ? token
      ? `${normalizedBase}/e/${encodeURIComponent(slug)}/enter?t=${encodeURIComponent(token)}`
      : ""
    : `${normalizedBase}/e/${encodeURIComponent(slug)}`;

  useEffect(() => {
    if (!qrUrl) return;
    let cancelled = false;

    void QRCode.toDataURL(qrUrl, {
      margin: 1,
      width: 1024,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0B1F4B",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl("");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [qrUrl]);

  const progressPercent =
    isRotatingQr && periodSec > 0
      ? Math.max(0, Math.min(100, (remainingMs / (periodSec * 1000)) * 100))
      : 100;
  const secondsDisplay = Math.ceil(remainingMs / 1000);

  const overrideLabels: string[] = [];
  if (activeOverrides.disableQr) overrideLabels.push("QR kapalı");
  if (activeOverrides.windowMode === "open") overrideLabels.push("Form zorla açık");
  if (activeOverrides.windowMode === "closed") overrideLabels.push("Form zorla kapalı");
  if (activeOverrides.disableVerbalCode) overrideLabels.push("Sözlü kod kapalı");
  if (activeOverrides.disableTurnstile) overrideLabels.push("Turnstile kapalı");

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#0B1F4B] px-6 py-6 text-[#FBFAF7] sm:px-10 sm:py-8">
      {overrideLabels.length > 0 ? (
        <div className="mx-auto mb-3 flex w-full max-w-7xl justify-center lg:justify-start">
          <div
            role="status"
            className="inline-flex items-center gap-2 rounded-lg border border-red-400/60 bg-red-600/90 px-4 py-1.5 text-xs font-bold tracking-wide text-white shadow-md sm:text-sm"
          >
            <span className="h-2 w-2 rounded-full bg-white" />
            <span>ACİL MOD: {overrideLabels.join(" · ")}</span>
          </div>
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-8 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
        {/* Left column: Event info, instructions, window status, countdown */}
        <div className="flex max-w-xl flex-col items-center text-center lg:items-start lg:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2.5 lg:justify-start">
            <span className="inline-flex items-center rounded-full bg-white/10 px-4 py-1.5 text-sm font-bold tracking-widest text-[#FBFAF7]">
              {siteConfig.shortName}
            </span>
            {seriesLine ? (
              <span className="inline-flex items-center rounded-full bg-[#E8692E] px-4 py-1.5 text-sm font-semibold tracking-wide text-white">
                {seriesLine}
              </span>
            ) : null}
          </div>

          <h1 className="mt-5 font-serif text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
            {title}
          </h1>

          <p className="mt-5 text-xl font-medium text-[#FBFAF7]/90 sm:text-2xl">
            Katılım sertifikanı almak için QR kodu okut
          </p>

          {winState === "before" ? (
            <div
              role="status"
              className="mt-6 inline-flex items-center gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-5 py-3 text-lg font-semibold text-amber-200"
            >
              <span className="h-3 w-3 rounded-full bg-amber-400" />
              Form henüz açılmadı
            </div>
          ) : winState === "after" ? (
            <div
              role="status"
              className="mt-6 inline-flex items-center gap-2.5 rounded-xl border border-rose-400/40 bg-rose-500/15 px-5 py-3 text-lg font-semibold text-rose-200"
            >
              <span className="h-3 w-3 rounded-full bg-rose-400" />
              Form kapandı
            </div>
          ) : (
            <div
              role="status"
              className="mt-6 inline-flex items-center gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-5 py-2.5 text-base font-semibold text-emerald-200"
            >
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
              Form açık
            </div>
          )}

          {isRotatingQr ? (
            <div className="mt-8 w-full max-w-md space-y-2.5">
              <div className="flex items-center justify-between text-sm font-medium text-[#FBFAF7]/80">
                <span>QR kod yenileniyor</span>
                <span className="tabular-nums font-semibold text-[#E8692E]">
                  {secondsDisplay} sn
                </span>
              </div>
              <div
                className="h-3 w-full overflow-hidden rounded-full bg-white/15"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={periodSec}
                aria-valuenow={secondsDisplay}
                aria-label="Sonraki QR koduna kalan süre"
              >
                <div
                  className="h-full rounded-full bg-[#E8692E] transition-[width] duration-100 ease-linear"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          ) : null}

          {fetchError ? (
            <p className="mt-4 text-sm text-amber-300" role="alert">
              Bağlantı yenileniyor…
            </p>
          ) : null}
        </div>

        {/* Right column: Large projector-ready QR */}
        <div className="flex shrink-0 items-center justify-center">
          <div
            className="flex items-center justify-center rounded-3xl bg-white p-4 shadow-2xl ring-4 ring-white/15 sm:p-5"
            style={{
              width: "min(80vh, 80vw)",
              height: "min(80vh, 80vw)",
              maxWidth: "100%",
            }}
          >
            {winState !== "open" ? (
              // The QR only appears while the form is open, so it can be left on
              // screen before the start time and switches on/off automatically.
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center text-[#0B1F4B]">
                <span className="text-2xl font-bold sm:text-3xl">
                  {winState === "before" ? "QR kod açılış saatinde burada görünecek" : "Form kapandı"}
                </span>
                <span className="text-base text-[#0B1F4B]/60 sm:text-lg">
                  {winState === "before"
                    ? "Bu ekranı açık bırakın, saat gelince otomatik başlar."
                    : "Katılımınız için teşekkürler!"}
                </span>
              </div>
            ) : qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="Etkinlik katılım QR kodu"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-base font-medium text-[#0B1F4B]/60">
                QR kod hazırlanıyor…
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
