import { z } from "zod";

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export type TextAlign = "left" | "center" | "right";

export type TextBox = {
  kind: "text";
  /** Normalized top-left X coordinate (0..1 relative to page width) */
  x: number;
  /** Normalized top-left Y coordinate (0..1 relative to page height) */
  y: number;
  /** Normalized width (0..1 relative to page width) */
  w: number;
  /** Normalized height (0..1 relative to page height) */
  h: number;
  /** Key into TemplateDef.fonts */
  font: string;
  /** Font size in points at a page height of 1000 units; scaled with actual page height */
  size: number;
  /** Minimum font size in points at a page height of 1000 units */
  minSize: number;
  /** Hex color string (#RRGGBB) */
  color: string;
  align: TextAlign;
  maxLines: number;
  uppercase?: boolean;
  /** Optional extra tracking in points at a page height of 1000 units */
  letterSpacing?: number;
  /**
   * Optional text pattern for a field. Placeholders: {fullName}, {fullNameDative}
   * (Turkish dative suffix for the name, e.g. "’e"), {eventTitle}, {dateLine}, {code},
   * {speaker}.
   * Lets a field wrap a value ("“{eventTitle}”") or embed it in a sentence; extra
   * field keys (beyond the standard ones) are drawn only when they have a template.
   */
  template?: string;
};

export type QrBox = {
  kind: "qr";
  /** Normalized top-left X coordinate (0..1 relative to page width) */
  x: number;
  /** Normalized top-left Y coordinate (0..1 relative to page height) */
  y: number;
  /** Square side length normalized to page height */
  size: number;
  /** Optional hex color (#RRGGBB) for dark QR modules */
  color?: string;
};

export type FieldBox = TextBox | QrBox;

export type StaticTextBox = TextBox & { text: string };

export type TemplateDecoration = "classic" | null;

export type TemplateDef = {
  id: string;
  /** Path relative to the template directory (png/jpg/pdf), or null for vector placeholder */
  background?: { file: string } | null;
  /** Page dimensions in PDF points, used when no background is provided */
  page: { width: number; height: number };
  /** Map of font key -> path relative to templates/ directory */
  fonts: Record<string, string>;
  fields: {
    fullName: TextBox;
    eventTitle?: TextBox;
    dateLine?: TextBox;
    verifyCode?: TextBox;
    verifyQr?: QrBox;
    [extra: string]: TextBox | QrBox | undefined;
  };
  /** Static vector decorations drawn only when background is null */
  decorate?: TemplateDecoration;
  staticTexts?: Array<StaticTextBox>;
};

export const TextBoxSchema = z.object({
  kind: z.literal("text"),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().positive().max(1),
  h: z.number().positive().max(1),
  font: z.string().min(1),
  size: z.number().positive(),
  minSize: z.number().positive(),
  color: z.string().regex(HEX_COLOR_REGEX, "Color must be #RRGGBB"),
  align: z.enum(["left", "center", "right"]),
  maxLines: z.number().int().positive(),
  uppercase: z.boolean().optional(),
  letterSpacing: z.number().min(0).optional(),
  template: z.string().min(1).optional(),
});

export const QrBoxSchema = z.object({
  kind: z.literal("qr"),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.number().positive().max(1),
  color: z.string().regex(HEX_COLOR_REGEX, "Color must be #RRGGBB").optional(),
});

export const FieldBoxSchema = z.discriminatedUnion("kind", [
  TextBoxSchema,
  QrBoxSchema,
]);

export const StaticTextBoxSchema = TextBoxSchema.extend({
  text: z.string(),
});

export const TemplateDefSchema = z
  .object({
    id: z.string().min(1),
    background: z
      .object({
        file: z.string().min(1),
      })
      .nullable()
      .optional(),
    page: z.object({
      width: z.number().positive(),
      height: z.number().positive(),
    }),
    fonts: z.record(z.string().min(1), z.string().min(1)),
    fields: z
      .object({
        fullName: TextBoxSchema,
        eventTitle: TextBoxSchema.optional(),
        dateLine: TextBoxSchema.optional(),
        verifyCode: TextBoxSchema.optional(),
        verifyQr: QrBoxSchema.optional(),
      })
      .catchall(FieldBoxSchema),
    decorate: z.enum(["classic"]).nullable().optional(),
    staticTexts: z.array(StaticTextBoxSchema).optional(),
  })
  .superRefine((tpl, ctx) => {
    const fontKeys = new Set(Object.keys(tpl.fonts));

    const checkTextBox = (box: TextBox, path: (string | number)[]) => {
      if (!fontKeys.has(box.font)) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "font"],
          message: `Unknown font key "${box.font}"`,
        });
      }
      if (box.minSize > box.size) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "minSize"],
          message: `minSize (${box.minSize}) cannot exceed size (${box.size})`,
        });
      }
    };

    for (const [key, field] of Object.entries(tpl.fields)) {
      if (field && field.kind === "text") {
        checkTextBox(field, ["fields", key]);
      }
    }

    tpl.staticTexts?.forEach((st, idx) => {
      checkTextBox(st, ["staticTexts", idx]);
    });
  });

/**
 * Validates an unknown JSON payload against TemplateDefSchema.
 */
export function parseTemplateDef(input: unknown): TemplateDef {
  const parsed = TemplateDefSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `- ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid certificate template definition:\n${details}`);
  }
  return parsed.data;
}

export function isTextBox(box: FieldBox | undefined): box is TextBox {
  return box !== undefined && box.kind === "text";
}

export function isQrBox(box: FieldBox | undefined): box is QrBox {
  return box !== undefined && box.kind === "qr";
}
