import { z } from "zod";

const FIELD_ID_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const SLUG_REGEX = /^[a-z0-9-]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const ShowIfSchema = z.object({
  field: z.string().min(1),
  equals: z.union([z.string(), z.boolean()]),
});

export type ShowIf = z.infer<typeof ShowIfSchema>;

const fieldBaseShape = {
  id: z
    .string()
    .regex(
      FIELD_ID_REGEX,
      "Field id must start with a letter and contain only ASCII letters, digits, or underscores"
    ),
  label: z.string().min(1),
  help: z.string().optional(),
  required: z.boolean().default(false),
  showIf: ShowIfSchema.optional(),
};

export const FieldSchema = z.discriminatedUnion("type", [
  z.object({
    ...fieldBaseShape,
    type: z.literal("text"),
    maxLength: z.number().int().positive().default(200),
    placeholder: z.string().optional(),
    pattern: z.string().optional(),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("email"),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("textarea"),
    maxLength: z.number().int().positive().default(2000),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("select"),
    options: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("multiselect"),
    options: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("rating"),
    min: z.number().int().default(1),
    max: z.number().int().default(5),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("consent"),
    text: z.string().min(1),
    linkHref: z.string().optional(),
  }),
  z.object({
    ...fieldBaseShape,
    type: z.literal("boolean"),
  }),
]);

export type Field = z.infer<typeof FieldSchema>;

export const SectionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  showIf: ShowIfSchema.optional(),
  fields: z.array(FieldSchema).min(1),
});

export type Section = z.infer<typeof SectionSchema>;

export const GateSchema = z.object({
  rotatingQr: z
    .object({
      periodSec: z.number().int().min(10).default(30),
      sessionMin: z.number().int().positive().default(15),
    })
    .optional(),
  verbalCode: z
    .object({
      enabled: z.boolean(),
    })
    .optional(),
});

export type Gate = z.infer<typeof GateSchema>;

export const ActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("certificate"),
    template: z.string().min(1),
    nameField: z.string().min(1).default("fullName"),
  }),
  z.object({
    type: z.literal("email"),
    template: z.enum(["certificate", "thanks"]),
    emailField: z.string().min(1).default("email"),
  }),
  z.object({
    type: z.literal("membership"),
    whenField: z.string().min(1).default("wantsMembership"),
    /** Answer value of whenField that creates a member record (true for a boolean field). */
    whenEquals: z.union([z.string(), z.boolean()]).default(true),
  }),
]);

export type Action = z.infer<typeof ActionSchema>;

const IsoDatetimeWithOffsetSchema = z.iso.datetime({ offset: true });

export const EventConfigSchema = z
  .object({
    slug: z
      .string()
      .regex(
        SLUG_REGEX,
        "Slug must contain only lowercase letters, digits, and hyphens"
      ),
    title: z.string().min(1),
    subtitle: z.string().optional(),
    series: z
      .object({
        name: z.string().min(1),
        index: z.number().int().positive(),
      })
      .optional(),
    speaker: z.string().min(1).optional(),
    location: z.string().min(1).optional(),
    date: z.string().regex(DATE_REGEX, "Date must be in YYYY-MM-DD format"),
    timezone: z.string().min(1).default("Europe/Istanbul"),
    window: z.object({
      opensAt: IsoDatetimeWithOffsetSchema,
      closesAt: IsoDatetimeWithOffsetSchema,
    }),
    gate: GateSchema.default({}),
    sections: z.array(SectionSchema).min(1),
    actions: z.array(ActionSchema).default([]),
    identity: z
      .object({
        nameField: z.string().min(1).default("fullName"),
        emailField: z.string().min(1).default("email"),
      })
      .default({ nameField: "fullName", emailField: "email" }),
  })
  .superRefine((event, ctx) => {
    const fieldIds = new Set<string>();

    event.sections.forEach((section, sIdx) => {
      section.fields.forEach((field, fIdx) => {
        if (fieldIds.has(field.id)) {
          ctx.addIssue({
            code: "custom",
            path: ["sections", sIdx, "fields", fIdx, "id"],
            message: `Duplicate field id "${field.id}"`,
          });
        } else {
          fieldIds.add(field.id);
        }

        if (field.type === "rating" && field.min > field.max) {
          ctx.addIssue({
            code: "custom",
            path: ["sections", sIdx, "fields", fIdx, "min"],
            message: `Rating field "${field.id}" has min (${field.min}) > max (${field.max})`,
          });
        }
      });
    });

    event.sections.forEach((section, sIdx) => {
      if (section.showIf && !fieldIds.has(section.showIf.field)) {
        ctx.addIssue({
          code: "custom",
          path: ["sections", sIdx, "showIf", "field"],
          message: `Section "${section.id}" showIf references unknown field "${section.showIf.field}"`,
        });
      }

      section.fields.forEach((field, fIdx) => {
        if (field.showIf && !fieldIds.has(field.showIf.field)) {
          ctx.addIssue({
            code: "custom",
            path: ["sections", sIdx, "fields", fIdx, "showIf", "field"],
            message: `Field "${field.id}" showIf references unknown field "${field.showIf.field}"`,
          });
        }
      });
    });

    if (!fieldIds.has(event.identity.nameField)) {
      ctx.addIssue({
        code: "custom",
        path: ["identity", "nameField"],
        message: `identity.nameField references unknown field "${event.identity.nameField}"`,
      });
    }

    if (!fieldIds.has(event.identity.emailField)) {
      ctx.addIssue({
        code: "custom",
        path: ["identity", "emailField"],
        message: `identity.emailField references unknown field "${event.identity.emailField}"`,
      });
    }

    event.actions.forEach((action, aIdx) => {
      if (action.type === "certificate" && !fieldIds.has(action.nameField)) {
        ctx.addIssue({
          code: "custom",
          path: ["actions", aIdx, "nameField"],
          message: `certificate action nameField references unknown field "${action.nameField}"`,
        });
      }
      if (action.type === "email" && !fieldIds.has(action.emailField)) {
        ctx.addIssue({
          code: "custom",
          path: ["actions", aIdx, "emailField"],
          message: `email action emailField references unknown field "${action.emailField}"`,
        });
      }
    });

    const opensMs = Date.parse(event.window.opensAt);
    const closesMs = Date.parse(event.window.closesAt);
    if (Number.isNaN(opensMs) || Number.isNaN(closesMs) || opensMs >= closesMs) {
      ctx.addIssue({
        code: "custom",
        path: ["window", "closesAt"],
        message: `window.opensAt (${event.window.opensAt}) must be before window.closesAt (${event.window.closesAt})`,
      });
    }
  });

export type EventConfig = z.infer<typeof EventConfigSchema>;

export function defineEvent(
  input: z.input<typeof EventConfigSchema>
): EventConfig {
  const result = EventConfigSchema.safeParse(input);
  if (!result.success) {
    const slugLabel =
      typeof input?.slug === "string" && input.slug.length > 0
        ? ` "${input.slug}"`
        : "";
    const details = result.error.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
        return `- ${path}: ${issue.message}`;
      })
      .join("\n");
    throw new Error(`Invalid event config${slugLabel}:\n${details}`);
  }
  return result.data;
}
