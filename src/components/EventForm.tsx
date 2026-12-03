"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Script from "next/script";
import { submitForm, type SubmitFormState } from "@/app/e/[event]/actions";
import type { EventConfig, Field, Section } from "@/core/config/schema";
import { isVisible } from "@/core/config/visibility";

declare global {
  interface Window {
    turnstile?: {
      reset?: () => void;
    };
  }
}

export interface EventFormProps {
  event: EventConfig;
  needsVerbalCode: boolean;
  turnstileSiteKey?: string;
  sessionExpiresAt?: number;
}

const INITIAL_STATE: SubmitFormState = { ok: false };
const EMAIL_HINT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateSectionClient(
  section: Section,
  answers: Record<string, unknown>
): Record<string, string> {
  const errors: Record<string, string> = {};

  for (const field of section.fields) {
    if (!isVisible(field.showIf, answers)) {
      continue;
    }

    const value = answers[field.id];

    switch (field.type) {
      case "text": {
        const str = typeof value === "string" ? value.trim() : "";
        if (field.required && str.length === 0) {
          errors[field.id] = "Bu alan zorunludur.";
        } else if (str.length > field.maxLength) {
          errors[field.id] = `En fazla ${field.maxLength} karakter girebilirsiniz.`;
        } else if (str.length > 0 && field.pattern) {
          const regex = new RegExp(field.pattern);
          if (!regex.test(str)) {
            errors[field.id] = "Geçersiz biçim.";
          }
        }
        break;
      }

      case "textarea": {
        const str = typeof value === "string" ? value.trim() : "";
        if (field.required && str.length === 0) {
          errors[field.id] = "Bu alan zorunludur.";
        } else if (str.length > field.maxLength) {
          errors[field.id] = `En fazla ${field.maxLength} karakter girebilirsiniz.`;
        }
        break;
      }

      case "email": {
        const str = typeof value === "string" ? value.trim() : "";
        if (field.required && str.length === 0) {
          errors[field.id] = "Bu alan zorunludur.";
        } else if (str.length > 0 && !EMAIL_HINT_REGEX.test(str)) {
          errors[field.id] = "Geçerli bir e-posta adresi giriniz.";
        }
        break;
      }

      case "select": {
        const str = typeof value === "string" ? value.trim() : "";
        if (field.required && str.length === 0) {
          errors[field.id] = "Bu alan zorunludur.";
        }
        break;
      }

      case "multiselect": {
        const arr = Array.isArray(value) ? value : [];
        if (field.required && arr.length === 0) {
          errors[field.id] = "En az bir seçenek seçmelisiniz.";
        }
        break;
      }

      case "rating": {
        const str = typeof value === "string" ? value.trim() : "";
        if (field.required && str.length === 0) {
          errors[field.id] = "Bu alan zorunludur.";
        }
        break;
      }

      case "consent": {
        if (field.required && value !== true) {
          errors[field.id] = "Devam etmek için onay vermelisiniz.";
        }
        break;
      }

      case "boolean": {
        if (field.required && value !== "true" && value !== "false") {
          errors[field.id] = "Lütfen Evet veya Hayır seçiniz.";
        }
        break;
      }
    }
  }

  return errors;
}

function findFirstErrorStep(
  visibleSections: Section[],
  errors: Record<string, string>
): number | null {
  for (let idx = 0; idx < visibleSections.length; idx += 1) {
    const section = visibleSections[idx];
    for (const field of section.fields) {
      if (field.id in errors) {
        return idx;
      }
    }
  }
  if ("verbalCode" in errors) {
    return visibleSections.length;
  }
  return null;
}

function formatRemainingTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[#E8692E] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#d55b22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8692E] disabled:cursor-not-allowed disabled:opacity-65"
    >
      {pending ? "Gönderiliyor…" : label}
    </button>
  );
}

export function EventForm({
  event,
  needsVerbalCode,
  turnstileSiteKey,
  sessionExpiresAt,
}: EventFormProps) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [verbalCode, setVerbalCode] = useState<string>("");
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [remainingSec, setRemainingSec] = useState<number | null>(() =>
    sessionExpiresAt ? Math.max(0, Math.ceil((sessionExpiresAt - Date.now()) / 1000)) : null
  );

  const answersRef = useRef<Record<string, unknown>>(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  // Countdown for session expiration display
  useEffect(() => {
    if (!sessionExpiresAt) return;
    const id = window.setInterval(() => {
      setRemainingSec(Math.max(0, Math.ceil((sessionExpiresAt - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionExpiresAt]);

  const visibleSections = useMemo(
    () => event.sections.filter((section) => isVisible(section.showIf, answers)),
    [event.sections, answers]
  );

  const totalSteps = visibleSections.length + 1;
  const clampedStep = Math.min(currentStep, totalSteps - 1);
  const isReviewStep = clampedStep === visibleSections.length;

  const [actionState, formAction] = useActionState(
    async (
      prevState: SubmitFormState,
      formData: FormData
    ): Promise<SubmitFormState> => {
      const result = await submitForm(event.slug, prevState, formData);

      if (!result.ok) {
        if (typeof window !== "undefined") {
          window.turnstile?.reset?.();
        }
        const serverErrors = result.errors ?? {};
        setFieldErrors(serverErrors);

        const latestVisible = event.sections.filter((section) =>
          isVisible(section.showIf, answersRef.current)
        );
        const targetStep = findFirstErrorStep(latestVisible, serverErrors);
        if (targetStep !== null) {
          setCurrentStep(targetStep);
        }
      }

      return result;
    },
    INITIAL_STATE
  );

  function setAnswer(fieldId: string, value: unknown) {
    setAnswers((prev) => ({ ...prev, [fieldId]: value }));
    setFieldErrors((prev) => {
      if (!(fieldId in prev)) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  }

  function toggleMultiselect(fieldId: string, option: string) {
    setAnswers((prev) => {
      const current = Array.isArray(prev[fieldId])
        ? (prev[fieldId] as string[])
        : [];
      const exists = current.includes(option);
      const next = exists
        ? current.filter((item) => item !== option)
        : [...current, option];
      return { ...prev, [fieldId]: next };
    });
    setFieldErrors((prev) => {
      if (!(fieldId in prev)) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  }

  function handleNextStep() {
    const activeSection = visibleSections[clampedStep];
    if (!activeSection) return;

    const stepErrors = validateSectionClient(activeSection, answers);
    if (Object.keys(stepErrors).length > 0) {
      setFieldErrors((prev) => ({ ...prev, ...stepErrors }));
      const firstErrorField = Object.keys(stepErrors)[0];
      if (firstErrorField) {
        const el = document.getElementById(`field-${firstErrorField}`);
        el?.focus();
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }

    setCurrentStep((prev) => Math.min(prev + 1, totalSteps - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handlePrevStep() {
    setCurrentStep((prev) => Math.max(0, prev - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    // Only allow submitting on the final review step (prevent premature Enter submission)
    if (!isReviewStep) {
      e.preventDefault();
      handleNextStep();
      return;
    }

    const allErrors: Record<string, string> = {};
    for (const section of visibleSections) {
      Object.assign(allErrors, validateSectionClient(section, answers));
    }
    if (needsVerbalCode && verbalCode.trim().length === 0) {
      allErrors.verbalCode = "Etkinlik kodu zorunludur.";
    }

    if (Object.keys(allErrors).length > 0) {
      e.preventDefault();
      setFieldErrors(allErrors);
      const targetStep = findFirstErrorStep(visibleSections, allErrors);
      if (targetStep !== null) {
        setCurrentStep(targetStep);
      }
    }
  }

  const certAction = event.actions.find((a) => a.type === "certificate");
  const nameFieldId =
    certAction?.type === "certificate"
      ? certAction.nameField
      : event.identity.nameField;
  const previewName =
    typeof answers[nameFieldId] === "string" && answers[nameFieldId].trim().length > 0
      ? answers[nameFieldId].trim()
      : "Ad Soyad";

  const stepTitle = isReviewStep
    ? "Kontrol"
    : visibleSections[clampedStep]?.title ?? "";
  const progressPercent = ((clampedStep + 1) / totalSteps) * 100;

  return (
    <div className="space-y-4">
      {turnstileSiteKey ? (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js"
          strategy="afterInteractive"
        />
      ) : null}

      {/* Session countdown & progress header */}
      <div className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span className="text-[#0B1F4B]">
            Adım {clampedStep + 1}/{totalSteps} ·{" "}
            <span className="text-[#E8692E]">{stepTitle}</span>
          </span>
          {remainingSec !== null ? (
            <span
              className={`tabular-nums rounded-full px-2.5 py-0.5 ${
                remainingSec === 0
                  ? "bg-rose-100 text-rose-700"
                  : remainingSec <= 120
                    ? "bg-amber-100 text-amber-800"
                    : "bg-[#0B1F4B]/5 text-[#0B1F4B]/75"
              }`}
            >
              {remainingSec === 0
                ? "Oturum süresi doldu"
                : `Kalan süre: ${formatRemainingTime(remainingSec)}`}
            </span>
          ) : null}
        </div>
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#0B1F4B]/10"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={clampedStep + 1}
          aria-label="Form ilerleme durumu"
        >
          <div
            className="h-full rounded-full bg-[#E8692E] transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {actionState.message ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-sm font-medium text-rose-800"
        >
          {actionState.message}
        </div>
      ) : null}

      <form
        action={formAction}
        onSubmit={handleFormSubmit}
        noValidate
        className="rounded-2xl border border-[#0B1F4B]/10 bg-white p-5 shadow-sm sm:p-7"
      >
        {/* Keep all visible section inputs mounted; hide inactive steps via CSS */}
        {visibleSections.map((section, stepIndex) => {
          const isActive = clampedStep === stepIndex;
          return (
            <section
              key={section.id}
              aria-hidden={!isActive}
              className={isActive ? "space-y-6" : "hidden"}
            >
              <div className="border-b border-[#0B1F4B]/10 pb-3">
                <h2 className="font-serif text-xl font-bold text-[#0B1F4B] sm:text-2xl">
                  {section.title}
                </h2>
                {section.description ? (
                  <p className="mt-1 text-sm text-[#0B1F4B]/70">
                    {section.description}
                  </p>
                ) : null}
              </div>

              <div className="space-y-5">
                {section.fields.map((field) => {
                  const fieldVisible = isVisible(field.showIf, answers);
                  return (
                    <div
                      key={field.id}
                      className={fieldVisible ? "block" : "hidden"}
                    >
                      <FieldControl
                        field={field}
                        value={answers[field.id]}
                        error={fieldErrors[field.id]}
                        onChange={(val) => setAnswer(field.id, val)}
                        onToggleOption={(opt) => toggleMultiselect(field.id, opt)}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* Final step: Kontrol */}
        <section
          aria-hidden={!isReviewStep}
          className={isReviewStep ? "space-y-6" : "hidden"}
        >
          <div className="border-b border-[#0B1F4B]/10 pb-3">
            <h2 className="font-serif text-xl font-bold text-[#0B1F4B] sm:text-2xl">
              Kontrol
            </h2>
            <p className="mt-1 text-sm text-[#0B1F4B]/70">
              Göndermeden önce sertifika bilgilerini kontrol et.
            </p>
          </div>

          {/* Certificate preview card */}
          <div className="rounded-2xl border-2 border-[#0B1F4B]/15 bg-[#FBFAF7] p-5 text-center sm:p-7">
            <p className="text-xs font-semibold tracking-wider text-[#0B1F4B]/65 uppercase">
              Sertifikanda adın böyle görünecek:
            </p>
            <div className="my-4 border-y border-[#E8692E]/35 py-5">
              <p className="break-words font-serif text-2xl font-bold text-[#0B1F4B] sm:text-3xl">
                {previewName}
              </p>
            </div>
            <p className="text-sm font-medium text-[#0B1F4B]/80">{event.title}</p>
          </div>

          {/* Verbal code input */}
          {needsVerbalCode ? (
            <div className="space-y-1.5">
              <label
                htmlFor="field-verbalCode"
                className="block text-sm font-semibold text-[#0B1F4B]"
              >
                Etkinlik kodu <span className="text-[#E8692E]">*</span>
              </label>
              <p
                id="help-verbalCode"
                className="text-xs text-[#0B1F4B]/65"
              >
                Etkinlik sırasında söylenen kod
              </p>
              <input
                id="field-verbalCode"
                name="verbalCode"
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={verbalCode}
                onChange={(e) => {
                  setVerbalCode(e.target.value);
                  setFieldErrors((prev) => {
                    if (!("verbalCode" in prev)) return prev;
                    const next = { ...prev };
                    delete next.verbalCode;
                    return next;
                  });
                }}
                aria-invalid={Boolean(fieldErrors.verbalCode)}
                aria-describedby={
                  fieldErrors.verbalCode
                    ? "help-verbalCode error-verbalCode"
                    : "help-verbalCode"
                }
                placeholder="Örn. ATOLYE26"
                className={`min-h-[48px] w-full rounded-xl border bg-white px-4 text-base text-[#0B1F4B] placeholder:text-[#0B1F4B]/35 focus:outline-none focus:ring-2 ${
                  fieldErrors.verbalCode
                    ? "border-rose-500 focus:ring-rose-200"
                    : "border-[#0B1F4B]/20 focus:border-[#0B1F4B] focus:ring-[#0B1F4B]/15"
                }`}
              />
              {fieldErrors.verbalCode ? (
                <p
                  id="error-verbalCode"
                  role="alert"
                  className="text-xs font-medium text-rose-600"
                >
                  {fieldErrors.verbalCode}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Turnstile widget */}
          {turnstileSiteKey ? (
            <div className="flex justify-center pt-1">
              <div
                className="cf-turnstile"
                data-sitekey={turnstileSiteKey}
                data-theme="light"
              />
            </div>
          ) : null}
        </section>

        {/* Navigation buttons */}
        <div className="mt-8 flex items-center gap-3 border-t border-[#0B1F4B]/10 pt-5">
          {clampedStep > 0 ? (
            <button
              type="button"
              onClick={handlePrevStep}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#0B1F4B]/20 bg-white px-5 text-base font-semibold text-[#0B1F4B] transition-colors hover:bg-[#0B1F4B]/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F4B]"
            >
              Geri
            </button>
          ) : null}

          {!isReviewStep ? (
            <button
              type="button"
              onClick={handleNextStep}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[#0B1F4B] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#0B1F4B]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F4B]"
            >
              İleri
            </button>
          ) : (
            <SubmitButton
              label={certAction ? "Gönder ve Sertifikanı Al" : "Formu Gönder"}
            />
          )}
        </div>
      </form>
    </div>
  );
}

interface FieldControlProps {
  field: Field;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
  onToggleOption: (option: string) => void;
}

function FieldControl({
  field,
  value,
  error,
  onChange,
  onToggleOption,
}: FieldControlProps) {
  const inputId = `field-${field.id}`;
  const helpId = field.help ? `help-${field.id}` : undefined;
  const errorId = error ? `error-${field.id}` : undefined;
  const describedBy =
    [helpId, errorId].filter(Boolean).join(" ") || undefined;

  const baseInputClasses = `min-h-[48px] w-full rounded-xl border bg-white px-4 text-base text-[#0B1F4B] placeholder:text-[#0B1F4B]/35 focus:outline-none focus:ring-2 ${
    error
      ? "border-rose-500 focus:ring-rose-200"
      : "border-[#0B1F4B]/20 focus:border-[#0B1F4B] focus:ring-[#0B1F4B]/15"
  }`;

  switch (field.type) {
    case "text":
    case "email": {
      const strVal = typeof value === "string" ? value : "";
      return (
        <div className="space-y-1.5">
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-[#0B1F4B]"
          >
            {field.label}{" "}
            {field.required ? <span className="text-[#E8692E]">*</span> : null}
          </label>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          <input
            id={inputId}
            name={field.id}
            type={field.type}
            autoComplete={field.type === "email" ? "email" : undefined}
            inputMode={field.type === "email" ? "email" : undefined}
            maxLength={field.type === "text" ? field.maxLength : undefined}
            placeholder={field.type === "text" ? field.placeholder : undefined}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={baseInputClasses}
          />
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </div>
      );
    }

    case "textarea": {
      const strVal = typeof value === "string" ? value : "";
      return (
        <div className="space-y-1.5">
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-[#0B1F4B]"
          >
            {field.label}{" "}
            {field.required ? <span className="text-[#E8692E]">*</span> : null}
          </label>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          <textarea
            id={inputId}
            name={field.id}
            rows={3}
            maxLength={field.maxLength}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={`${baseInputClasses} py-3`}
          />
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </div>
      );
    }

    case "select": {
      const strVal = typeof value === "string" ? value : "";
      return (
        <div className="space-y-1.5">
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-[#0B1F4B]"
          >
            {field.label}{" "}
            {field.required ? <span className="text-[#E8692E]">*</span> : null}
          </label>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          <select
            id={inputId}
            name={field.id}
            value={strVal}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={baseInputClasses}
          >
            <option value="">Seçiniz…</option>
            {field.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </div>
      );
    }

    case "multiselect": {
      const selected = Array.isArray(value) ? (value as string[]) : [];
      return (
        <fieldset
          id={inputId}
          tabIndex={-1}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="space-y-2"
        >
          <legend className="text-sm font-semibold text-[#0B1F4B]">
            {field.label}{" "}
            {field.required ? <span className="text-[#E8692E]">*</span> : null}
          </legend>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {field.options.map((option) => {
              const isChecked = selected.includes(option);
              return (
                <label
                  key={option}
                  className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
                    isChecked
                      ? "border-[#E8692E] bg-[#E8692E]/8 text-[#0B1F4B]"
                      : "border-[#0B1F4B]/15 bg-white text-[#0B1F4B]/85 hover:border-[#0B1F4B]/35"
                  }`}
                >
                  <input
                    type="checkbox"
                    name={field.id}
                    value={option}
                    checked={isChecked}
                    onChange={() => onToggleOption(option)}
                    className="h-5 w-5 rounded accent-[#E8692E]"
                  />
                  <span>{option}</span>
                </label>
              );
            })}
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </fieldset>
      );
    }

    case "rating": {
      const strVal = typeof value === "string" ? value : "";
      const scores: number[] = [];
      for (let n = field.min; n <= field.max; n += 1) {
        scores.push(n);
      }

      return (
        <fieldset
          id={inputId}
          tabIndex={-1}
          role="radiogroup"
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="space-y-2"
        >
          <legend className="text-sm font-semibold text-[#0B1F4B]">
            {field.label}{" "}
            {field.required ? <span className="text-[#E8692E]">*</span> : null}
          </legend>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {scores.map((score) => {
              const scoreStr = String(score);
              const isSelected = strVal === scoreStr;
              return (
                <label
                  key={score}
                  className={`flex min-h-[48px] min-w-[48px] flex-1 cursor-pointer items-center justify-center rounded-xl border text-base font-bold transition-colors ${
                    isSelected
                      ? "border-[#E8692E] bg-[#E8692E] text-white shadow-sm"
                      : "border-[#0B1F4B]/20 bg-white text-[#0B1F4B] hover:border-[#0B1F4B]/45"
                  }`}
                >
                  <input
                    type="radio"
                    name={field.id}
                    value={scoreStr}
                    checked={isSelected}
                    onChange={(e) => onChange(e.target.value)}
                    className="sr-only"
                  />
                  <span>{score}</span>
                </label>
              );
            })}
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </fieldset>
      );
    }

    case "consent": {
      const isChecked = value === true;
      return (
        <div className="space-y-1.5">
          <label
            htmlFor={inputId}
            className={`flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm leading-relaxed transition-colors ${
              error
                ? "border-rose-500 bg-rose-50/40"
                : isChecked
                  ? "border-[#0B1F4B]/35 bg-[#FBFAF7]"
                  : "border-[#0B1F4B]/15 bg-white"
            }`}
          >
            <input
              id={inputId}
              name={field.id}
              type="checkbox"
              value="on"
              checked={isChecked}
              onChange={(e) => onChange(e.target.checked)}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy}
              className="mt-0.5 h-5 w-5 shrink-0 rounded accent-[#E8692E]"
            />
            <span className="text-[#0B1F4B]/90">
              {field.text}{" "}
              {field.required ? <span className="text-[#E8692E]">*</span> : null}
              {field.linkHref ? (
                <>
                  {" "}
                  <a
                    href={field.linkHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#E8692E] underline underline-offset-2 hover:text-[#d55b22]"
                  >
                    Aydınlatma metnini oku
                  </a>
                </>
              ) : null}
            </span>
          </label>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </div>
      );
    }

    case "boolean": {
      const strVal = typeof value === "string" ? value : "";
      const options = [
        { label: "Evet", val: "true" },
        { label: "Hayır", val: "false" },
      ] as const;

      return (
        <fieldset
          id={inputId}
          tabIndex={-1}
          role="radiogroup"
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className="space-y-2"
        >
          <legend className="text-sm font-semibold text-[#0B1F4B]">
            {field.label}{" "}
            {field.required ? <span className="text-[#E8692E]">*</span> : null}
          </legend>
          {field.help ? (
            <p id={helpId} className="text-xs text-[#0B1F4B]/65">
              {field.help}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            {options.map((opt) => {
              const isSelected = strVal === opt.val;
              return (
                <label
                  key={opt.val}
                  className={`flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border text-base font-semibold transition-colors ${
                    isSelected
                      ? "border-[#E8692E] bg-[#E8692E] text-white shadow-sm"
                      : "border-[#0B1F4B]/20 bg-white text-[#0B1F4B] hover:border-[#0B1F4B]/45"
                  }`}
                >
                  <input
                    type="radio"
                    name={field.id}
                    value={opt.val}
                    checked={isSelected}
                    onChange={(e) => onChange(e.target.value)}
                    className="sr-only"
                  />
                  <span>{opt.label}</span>
                </label>
              );
            })}
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-xs font-medium text-rose-600">
              {error}
            </p>
          ) : null}
        </fieldset>
      );
    }
  }
}
