import { z } from "zod";
import type { EventConfig, Field } from "@/core/config/schema";
import { visibleFields } from "@/core/config/visibility";

const REQUIRED_MSG = "Bu alan zorunludur.";

function stripControlChars(input: string, preserveNewline: boolean): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (
      (code <= 0x1f && (!preserveNewline || code !== 0x0a)) ||
      (code >= 0x7f && code <= 0x9f)
    ) {
      continue;
    }
    out += input[i];
  }
  return out;
}

function sanitizeString(value: unknown, preserveNewline: boolean): unknown {
  if (typeof value !== "string") {
    return value;
  }
  return stripControlChars(value, preserveNewline).trim();
}

function buildFieldSchema(field: Field): z.ZodType {
  switch (field.type) {
    case "text": {
      const patternRegex = field.pattern ? new RegExp(field.pattern) : null;

      return z.preprocess((raw) => {
        if (raw === undefined || raw === null) return undefined;
        const cleaned = sanitizeString(raw, false);
        if (!field.required && cleaned === "") return undefined;
        return cleaned;
      }, (() => {
        let s = z
          .string({
            error: (issue) =>
              issue.input === undefined
                ? REQUIRED_MSG
                : "Geçerli bir metin giriniz.",
          })
          .max(
            field.maxLength,
            `En fazla ${field.maxLength} karakter girebilirsiniz.`
          );

        if (field.required) {
          s = s.min(1, REQUIRED_MSG);
        }

        if (patternRegex) {
          s = s.regex(patternRegex, "Geçersiz biçim.");
        }

        return field.required ? s : s.optional();
      })());
    }

    case "textarea": {
      return z.preprocess((raw) => {
        if (raw === undefined || raw === null) return undefined;
        const cleaned = sanitizeString(raw, true);
        if (!field.required && cleaned === "") return undefined;
        return cleaned;
      }, (() => {
        let s = z
          .string({
            error: (issue) =>
              issue.input === undefined
                ? REQUIRED_MSG
                : "Geçerli bir metin giriniz.",
          })
          .max(
            field.maxLength,
            `En fazla ${field.maxLength} karakter girebilirsiniz.`
          );

        if (field.required) {
          s = s.min(1, REQUIRED_MSG);
        }

        return field.required ? s : s.optional();
      })());
    }

    case "email": {
      return z.preprocess((raw) => {
        if (raw === undefined || raw === null) return undefined;
        const cleaned = sanitizeString(raw, false);
        if (typeof cleaned === "string") {
          const lower = cleaned.toLowerCase();
          if (!field.required && lower === "") return undefined;
          return lower;
        }
        return cleaned;
      }, (() => {
        const emailSchema = z
          .string({
            error: (issue) =>
              issue.input === undefined
                ? REQUIRED_MSG
                : "Geçerli bir e-posta adresi giriniz.",
          })
          .min(1, REQUIRED_MSG)
          .pipe(z.email({ error: "Geçerli bir e-posta adresi giriniz." }));

        return field.required ? emailSchema : emailSchema.optional();
      })());
    }

    case "select": {
      const allowed = new Set(field.options);

      return z.preprocess((raw) => {
        if (raw === undefined || raw === null) return undefined;
        const cleaned = sanitizeString(raw, false);
        if (!field.required && cleaned === "") return undefined;
        return cleaned;
      }, (() => {
        const selectSchema = z
          .string({
            error: (issue) =>
              issue.input === undefined
                ? REQUIRED_MSG
                : "Geçersiz bir seçenek seçtiniz.",
          })
          .min(1, REQUIRED_MSG)
          .refine((val) => allowed.has(val), {
            message: "Geçersiz bir seçenek seçtiniz.",
          });

        return field.required ? selectSchema : selectSchema.optional();
      })());
    }

    case "multiselect": {
      const allowed = new Set(field.options);

      return z.preprocess((raw) => {
        if (raw === undefined || raw === null) {
          return field.required ? undefined : undefined;
        }
        if (Array.isArray(raw)) {
          return raw.map((item) => sanitizeString(item, false));
        }
        return raw;
      }, (() => {
        const itemSchema = z
          .string({ error: "Geçersiz bir seçenek seçtiniz." })
          .refine((val) => allowed.has(val), {
            message: "Geçersiz bir seçenek seçtiniz.",
          });

        let arrSchema = z.array(itemSchema, {
          error: (issue) =>
            issue.input === undefined
              ? "En az bir seçenek seçmelisiniz."
              : "Geçersiz seçim formatı.",
        });

        if (field.required) {
          arrSchema = arrSchema.min(1, "En az bir seçenek seçmelisiniz.");
        }

        return field.required ? arrSchema : arrSchema.optional();
      })());
    }

    case "rating": {
      return z.preprocess((raw) => {
        if (raw === undefined || raw === null) return undefined;
        if (typeof raw === "string") {
          const cleaned = stripControlChars(raw, false).trim();
          if (cleaned === "") return undefined;
          const parsed = Number(cleaned);
          return Number.isNaN(parsed) ? raw : parsed;
        }
        return raw;
      }, (() => {
        const numSchema = z
          .number({
            error: (issue) =>
              issue.input === undefined
                ? REQUIRED_MSG
                : "Geçerli bir puan giriniz.",
          })
          .int("Puan tam sayı olmalıdır.")
          .min(field.min, `Puan en az ${field.min} olmalıdır.`)
          .max(field.max, `Puan en fazla ${field.max} olmalıdır.`);

        return field.required ? numSchema : numSchema.optional();
      })());
    }

    case "consent": {
      return z.preprocess((raw) => {
        if (raw === true || raw === "true" || raw === "on") return true;
        if (
          raw === false ||
          raw === "false" ||
          raw === undefined ||
          raw === null ||
          raw === ""
        ) {
          return false;
        }
        return raw;
      }, (() => {
        const boolSchema = z.boolean({ error: "Geçersiz onay değeri." });
        if (field.required) {
          return boolSchema.refine((val) => val === true, {
            message: "Devam etmek için onay vermelisiniz.",
          });
        }
        return boolSchema;
      })());
    }

    case "boolean": {
      return z.preprocess((raw) => {
        if (raw === true || raw === "true") return true;
        if (raw === false || raw === "false") return false;
        if (raw === undefined || raw === null || raw === "") return undefined;
        return raw;
      }, (() => {
        const boolSchema = z.boolean({
          error: (issue) =>
            issue.input === undefined
              ? REQUIRED_MSG
              : "Lütfen Evet veya Hayır seçiniz.",
        });
        return field.required ? boolSchema : boolSchema.optional();
      })());
    }
  }
}

export function buildAnswerSchema(
  event: EventConfig,
  answers: Record<string, unknown>
): z.ZodObject<Record<string, z.ZodType>> {
  const fields = visibleFields(event, answers);
  const shape: Record<string, z.ZodType> = {};

  for (const field of fields) {
    shape[field.id] = buildFieldSchema(field);
  }

  return z.object(shape);
}

export type ParseSubmissionResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; errors: Record<string, string> };

export function parseSubmission(
  event: EventConfig,
  raw: Record<string, unknown>
): ParseSubmissionResult {
  const schema = buildAnswerSchema(event, raw);
  const result = schema.safeParse(raw);

  if (result.success) {
    return { ok: true, data: result.data };
  }

  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "_form";
    if (!(key in errors)) {
      errors[key] = issue.message;
    }
  }

  return { ok: false, errors };
}
