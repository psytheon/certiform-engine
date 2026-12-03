"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { EventConfig } from "@/core/config/schema";
import { parseSubmission } from "@/core/form/validate";
import {
  MAX_VERBAL_TRIES,
  checkVerbalCode,
  sessionCookieName,
  signSession,
  verifySession,
  windowState,
} from "@/core/gate";
import { getEnv, getVerbalHash } from "@/server/env";
import { getLiveEvent } from "@/server/overrides";
import { processSubmissionDeferred } from "@/server/pipeline";
import { verifyTurnstile } from "@/server/turnstile";

export interface SubmitFormState {
  ok: false;
  errors?: Record<string, string>;
  message?: string;
  values?: Record<string, unknown>;
}

function collectRawAnswers(
  event: EventConfig,
  formData: FormData
): Record<string, unknown> {
  const raw: Record<string, unknown> = {};

  for (const section of event.sections) {
    for (const field of section.fields) {
      if (field.type === "multiselect") {
        raw[field.id] = formData
          .getAll(field.id)
          .filter((value): value is string => typeof value === "string");
      } else if (field.type === "consent") {
        const val = formData.get(field.id);
        raw[field.id] = val === "on" || val === "true";
      } else if (field.type === "boolean") {
        const val = formData.get(field.id);
        raw[field.id] = val === "true" || val === "false" ? val : undefined;
      } else {
        const val = formData.get(field.id);
        raw[field.id] = typeof val === "string" ? val : undefined;
      }
    }
  }

  return raw;
}

function extractClientIp(reqHeaders: Headers): string | undefined {
  const xff = reqHeaders.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = reqHeaders.get("x-real-ip")?.trim();
  return realIp || undefined;
}

export async function submitForm(
  slug: string,
  _prevState: SubmitFormState,
  formData: FormData
): Promise<SubmitFormState> {
  const live = await getLiveEvent(slug);
  if (!live) {
    return {
      ok: false,
      message: "Etkinlik bulunamadı.",
    };
  }
  const { event, skipTurnstile } = live;

  const raw = collectRawAnswers(event, formData);
  const nowMs = Date.now();
  const state = windowState(event, nowMs);

  if (state === "before") {
    return {
      ok: false,
      message: "Form henüz açılmadı.",
      values: raw,
    };
  }

  if (state === "after") {
    return {
      ok: false,
      message: "Form kapandı.",
      values: raw,
    };
  }

  let redirectTarget: string | null = null;

  try {
    const env = getEnv();
    const cookieStore = await cookies();
    const cookieName = sessionCookieName(event.slug);

    // 1. Verify rotating QR session cookie if enabled
    let session = null;
    if (event.gate.rotatingQr) {
      const rawCookie = cookieStore.get(cookieName)?.value;
      session = rawCookie
        ? verifySession(env.SESSION_SECRET, rawCookie, event.slug, nowMs)
        : null;

      if (!session) {
        return {
          ok: false,
          message: "Oturum süren doldu, QR'ı tekrar okut.",
          values: raw,
        };
      }
    }

    // 2. Verify Turnstile with client IP from request headers
    const reqHeaders = await headers();
    const clientIp = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") ?? undefined;

    if (!skipTurnstile) {
      const rawTurnstile = formData.get("cf-turnstile-response");
      const turnstileToken = typeof rawTurnstile === "string" ? rawTurnstile : "";

      const turnstileOk = await verifyTurnstile(turnstileToken, clientIp);
      if (!turnstileOk) {
        return {
          ok: false,
          message: "Güvenlik doğrulaması başarısız oldu. Lütfen tekrar dene.",
          values: raw,
        };
      }
    }

    // 3. Verify verbal code if enabled
    if (event.gate.verbalCode?.enabled) {
      if (session && session.codeTries >= MAX_VERBAL_TRIES) {
        return {
          ok: false,
          errors: {
            verbalCode:
              "Çok fazla hatalı deneme yaptın. Lütfen ekrandaki güncel QR kodu tekrar okut.",
          },
          values: raw,
        };
      }

      const rawVerbal = formData.get("verbalCode");
      const verbalInput = typeof rawVerbal === "string" ? rawVerbal : "";
      const expectedHash = getVerbalHash(event.slug);

      if (!expectedHash) {
        return {
          ok: false,
          message:
            "Etkinlik kodu doğrulaması şu an yapılamıyor. Lütfen görevliye bildir.",
          values: raw,
        };
      }

      if (!verbalInput.trim()) {
        return {
          ok: false,
          errors: {
            verbalCode: "Etkinlik kodu zorunludur.",
          },
          values: raw,
        };
      }

      const codeValid = checkVerbalCode(verbalInput, expectedHash);
      if (!codeValid) {
        if (session) {
          const nextTries = session.codeTries + 1;
          const updatedSession = { ...session, codeTries: nextTries };
          const remainingSec = Math.max(
            1,
            Math.floor((session.exp - nowMs) / 1000)
          );
          cookieStore.set(
            cookieName,
            signSession(env.SESSION_SECRET, updatedSession),
            {
              httpOnly: true,
              secure: process.env.NODE_ENV === "production",
              sameSite: "lax",
              path: "/",
              maxAge: remainingSec,
            }
          );

          const triesLeft = MAX_VERBAL_TRIES - nextTries;
          return {
            ok: false,
            errors: {
              verbalCode:
                triesLeft <= 0
                  ? "Etkinlik kodu hatalı. Deneme hakkın doldu, ekrandaki QR kodu tekrar okut."
                  : `Etkinlik kodu hatalı. Kalan deneme hakkı: ${triesLeft}.`,
            },
            values: raw,
          };
        }

        return {
          ok: false,
          errors: {
            verbalCode: "Etkinlik kodu hatalı. Lütfen kontrol edip tekrar dene.",
          },
          values: raw,
        };
      }
    }

    // 4. Validate form submission answers
    const parsed = parseSubmission(event, raw);
    if (!parsed.ok) {
      return {
        ok: false,
        errors: parsed.errors,
        values: raw,
      };
    }

    // 5. Persist submission and schedule deferred email delivery
    const { result, deferred } = await processSubmissionDeferred(
      event,
      parsed.data,
      {
        ip: clientIp,
        userAgent,
      }
    );

    if (!result.ok) {
      return {
        ok: false,
        message: result.error,
        values: raw,
      };
    }

    after(deferred);

    // One QR scan = one submission: end the gate session so the same device
    // cannot submit again for absent friends without re-scanning the live QR.
    if (event.gate.rotatingQr) {
      cookieStore.delete({ name: cookieName, path: "/" });
    }

    const encodedSlug = encodeURIComponent(event.slug);
    // SECURITY: Never expose an existing certificate code on duplicate submissions.
    if (result.duplicate) {
      redirectTarget = `/e/${encodedSlug}/done?d=1`;
    } else if (result.certificateCode) {
      redirectTarget = `/e/${encodedSlug}/done?c=${encodeURIComponent(result.certificateCode)}`;
    } else {
      redirectTarget = `/e/${encodedSlug}/done`;
    }
  } catch (error) {
    console.error("[actions/submitForm] Unexpected submission error:", error);
    return {
      ok: false,
      message:
        "Gönderim sırasında beklenmeyen bir hata oluştu. Lütfen tekrar dene.",
      values: raw,
    };
  }

  redirect(redirectTarget);
}
