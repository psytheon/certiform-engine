import type { EventConfig } from "@/core/config/schema";
import { renderCertificate } from "@/core/certificate/render";
import { ipHash, newCertificateCode } from "./codes";
import {
  findSubmission,
  getCertificateBySubmission,
  insertCertificate,
  insertSubmission,
  setEmailStatus,
  upsertMember,
} from "./db";
import { getEnv } from "./env";
import { sendCertificateEmail, sendThanksEmail } from "./mail";

export type SubmitResult =
  | {
      ok: true;
      submissionId: string;
      certificateCode?: string;
      duplicate: boolean;
    }
  | { ok: false; error: string };

export interface SubmitMeta {
  ip?: string;
  userAgent?: string;
}

export interface DeferredSubmitResult {
  result: SubmitResult;
  deferred: () => Promise<void>;
}

const MAX_CODE_COLLISION_RETRIES = 3;

const noopDeferred = async (): Promise<void> => {};

/**
 * Formats the event date line shown on certificates and download pages.
 * Example: "02.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 1" (series is optional).
 */
export function formatDateLine(event: Pick<EventConfig, "date" | "series">): string {
  const parts = event.date.split("-");
  const formattedDate =
    parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : event.date;

  if (event.series) {
    return `${formattedDate} · ${event.series.name} – Etkinlik ${event.series.index}`;
  }

  return formattedDate;
}

/**
 * Builds the public verification URL for a certificate code.
 */
export function buildVerifyUrl(code: string, baseUrl?: string): string {
  const rawBase = baseUrl ?? getPublicBaseUrl();
  const normalizedBase = rawBase.replace(/\/+$/, "");
  return `${normalizedBase}/v/${encodeURIComponent(code)}`;
}

function getPublicBaseUrl(): string {
  const fromProcess = process.env.PUBLIC_BASE_URL?.trim();
  if (fromProcess) {
    return fromProcess;
  }
  return getEnv().PUBLIC_BASE_URL;
}

function getIpHashSecret(): string {
  const fromProcess = process.env.SESSION_SECRET?.trim();
  if (fromProcess) {
    return fromProcess;
  }
  return getEnv().SESSION_SECRET;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function isCertificateCodeCollision(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const errObj = error as { code?: unknown; message?: unknown; details?: unknown };
  const pgCode = typeof errObj.code === "string" ? errObj.code : "";
  const message = typeof errObj.message === "string" ? errObj.message : "";
  const details = typeof errObj.details === "string" ? errObj.details : "";

  const isUnique = pgCode === "23505" || message.includes("23505");
  if (!isUnique) {
    return false;
  }

  // Only retry when the unique violation is on the primary key (code), not submission_id
  const combined = `${message} ${details}`.toLowerCase();
  return !combined.includes("submission_id");
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message.slice(0, 500);
  }
  return String(error).slice(0, 500);
}

async function createCertificateWithRetry(params: {
  submissionId: string;
  slug: string;
  fullName: string;
}): Promise<string> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_CODE_COLLISION_RETRIES; attempt += 1) {
    const code = newCertificateCode();
    try {
      await insertCertificate({
        code,
        submissionId: params.submissionId,
        slug: params.slug,
        fullName: params.fullName,
      });
      return code;
    } catch (error) {
      lastError = error;
      if (
        isCertificateCodeCollision(error) &&
        attempt < MAX_CODE_COLLISION_RETRIES
      ) {
        continue;
      }
      throw error;
    }
  }

  throw lastError;
}

/**
 * Executes DB writes for a valid, already-gated submission and returns a
 * `deferred` callback for email rendering/sending (ideal for Next.js `after()`).
 */
export async function processSubmissionDeferred(
  event: EventConfig,
  answers: Record<string, unknown>,
  meta: SubmitMeta = {}
): Promise<DeferredSubmitResult> {
  const rawEmail = asNonEmptyString(answers[event.identity.emailField]);
  const fullName = asNonEmptyString(answers[event.identity.nameField]);

  if (!rawEmail || !fullName) {
    return {
      result: {
        ok: false,
        error: "Ad soyad ve e-posta alanları zorunludur.",
      },
      deferred: noopDeferred,
    };
  }

  const email = rawEmail.toLowerCase();

  try {
    // 1. Dedupe check before inserting
    const existing = await findSubmission(event.slug, email);
    if (existing) {
      const existingCert = await getCertificateBySubmission(existing.id);
      return {
        result: {
          ok: true,
          submissionId: existing.id,
          certificateCode: existingCert?.code,
          duplicate: true,
        },
        deferred: noopDeferred,
      };
    }

    // 2. Insert submission (handle concurrent race via unique violation)
    const hashedIp = meta.ip ? ipHash(meta.ip, getIpHashSecret()) : null;
    const inserted = await insertSubmission({
      slug: event.slug,
      email,
      fullName,
      answers,
      ipHash: hashedIp,
      userAgent: meta.userAgent ?? null,
    });

    if ("conflict" in inserted) {
      const raced = await findSubmission(event.slug, email);
      if (raced) {
        const racedCert = await getCertificateBySubmission(raced.id);
        return {
          result: {
            ok: true,
            submissionId: raced.id,
            certificateCode: racedCert?.code,
            duplicate: true,
          },
          deferred: noopDeferred,
        };
      }

      return {
        result: {
          ok: false,
          error: "Bu e-posta adresiyle daha önce kayıt yapılmış.",
        },
        deferred: noopDeferred,
      };
    }

    const submissionId = inserted.id;

    // 3. Run configured event actions in order
    let certificateInfo:
      | { code: string; template: string; fullName: string }
      | undefined;
    let hasCertificateEmailAction = false;
    const deferredEmailTasks: Array<() => Promise<void>> = [];

    for (const action of event.actions) {
      if (action.type === "certificate") {
        const certName = asNonEmptyString(answers[action.nameField]) ?? fullName;
        const code = await createCertificateWithRetry({
          submissionId,
          slug: event.slug,
          fullName: certName,
        });
        certificateInfo = {
          code,
          template: action.template,
          fullName: certName,
        };
      } else if (action.type === "email") {
        const recipientEmail =
          asNonEmptyString(answers[action.emailField])?.toLowerCase() ?? email;

        if (action.template === "certificate") {
          hasCertificateEmailAction = true;
        }

        deferredEmailTasks.push(async () => {
          if (action.template === "certificate" && certificateInfo) {
            const { code, template, fullName: certName } = certificateInfo;
            try {
              const verifyUrl = buildVerifyUrl(code);
              const pdf = await renderCertificate(template, {
                fullName: certName,
                eventTitle: event.title,
                dateLine: formatDateLine(event),
                speaker: event.speaker,
                code,
                verifyUrl,
              });
              await sendCertificateEmail({
                to: recipientEmail,
                fullName: certName,
                event,
                code,
                verifyUrl,
                pdf,
              });
              await setEmailStatus(code, "sent");
            } catch (error) {
              console.error(
                `[pipeline] Certificate email failed for ${code}:`,
                error
              );
              try {
                await setEmailStatus(code, "failed", formatErrorMessage(error));
              } catch (statusError) {
                console.error(
                  `[pipeline] Failed to record email_status='failed' for ${code}:`,
                  statusError
                );
              }
            }
          } else {
            try {
              await sendThanksEmail({
                to: recipientEmail,
                fullName,
                event,
              });
            } catch (error) {
              console.error(
                `[pipeline] Thanks email failed for ${recipientEmail}:`,
                error
              );
            }
          }
        });
      } else if (action.type === "membership") {
        if (answers[action.whenField] === action.whenEquals) {
          await upsertMember({
            email,
            fullName,
            studentNo: asNonEmptyString(answers.studentNo) ?? null,
            phone: asNonEmptyString(answers.phone) ?? null,
            units: asStringArray(answers.units),
            department: asNonEmptyString(answers.department) ?? null,
            year: asNonEmptyString(answers.year) ?? null,
            consentAt: new Date().toISOString(),
            sourceEvent: event.slug,
            // Demo rehearsals may only add new (demo) members, never edit real ones.
            updateExisting: event.slug !== "demo",
          });
        }
      }
    }

    // If a certificate was created without a certificate email action, mark it skipped
    if (certificateInfo && !hasCertificateEmailAction) {
      await setEmailStatus(certificateInfo.code, "skipped");
    }

    const deferred = async (): Promise<void> => {
      for (const task of deferredEmailTasks) {
        await task();
      }
    };

    return {
      result: {
        ok: true,
        submissionId,
        certificateCode: certificateInfo?.code,
        duplicate: false,
      },
      deferred,
    };
  } catch (error) {
    console.error("[pipeline] processSubmission failed:", error);
    return {
      result: {
        ok: false,
        error: "Kayıt işlemi sırasında beklenmeyen bir hata oluştu.",
      },
      deferred: noopDeferred,
    };
  }
}

/**
 * Orchestrates all actions for a valid, already-gated submission (including emails).
 */
export async function processSubmission(
  event: EventConfig,
  answers: Record<string, unknown>,
  meta: SubmitMeta = {}
): Promise<SubmitResult> {
  const { result, deferred } = await processSubmissionDeferred(
    event,
    answers,
    meta
  );
  await deferred();
  return result;
}
