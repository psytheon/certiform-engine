import { describe, expect, it } from "vitest";
import { defineEvent, EventConfigSchema } from "./schema";
import { getEvent, listEvents } from "../../../events";

function baseEventInput() {
  return {
    slug: "test-event",
    title: "Test Event",
    date: "2026-12-02",
    window: {
      opensAt: "2026-12-02T12:00:00+03:00",
      closesAt: "2026-12-02T18:00:00+03:00",
    },
    sections: [
      {
        id: "main",
        title: "Main",
        fields: [
          { id: "fullName", type: "text" as const, label: "Name", required: true },
          { id: "email", type: "email" as const, label: "Email", required: true },
        ],
      },
    ],
  };
}

describe("EventConfigSchema and defineEvent", () => {
  it("parses ornek-etkinlik and exposes it via events registry", () => {
    const event = getEvent("ornek-etkinlik");
    expect(event).toBeDefined();
    expect(event?.slug).toBe("ornek-etkinlik");
    expect(event?.timezone).toBe("Europe/Istanbul");
    expect(event?.identity).toEqual({ nameField: "fullName", emailField: "email" });
    expect(event?.actions).toEqual([
      { type: "certificate", template: "default", nameField: "fullName" },
      { type: "email", template: "certificate", emailField: "email" },
      { type: "membership", whenField: "wantsMembership", whenEquals: "Evet" },
    ]);
    expect(listEvents().map((e) => e.slug)).toContain("ornek-etkinlik");
    expect(getEvent("non-existent")).toBeUndefined();
  });

  it("rejects duplicate field ids across sections", () => {
    const input = baseEventInput();
    input.sections.push({
      id: "second",
      title: "Second",
      fields: [{ id: "fullName", type: "text", label: "Duplicate", required: false }],
    });

    expect(() => defineEvent(input)).toThrow(/Duplicate field id "fullName"/);
  });

  it("rejects section showIf referencing a non-existent field", () => {
    const input = baseEventInput();
    input.sections.push({
      id: "conditional",
      title: "Conditional",
      showIf: { field: "doesNotExist", equals: true },
      fields: [{ id: "extra", type: "text", label: "Extra", required: false }],
    } as never);

    expect(() => defineEvent(input)).toThrow(/unknown field "doesNotExist"/);
  });

  it("rejects field showIf referencing a non-existent field", () => {
    const input = baseEventInput();
    input.sections[0].fields.push({
      id: "extra",
      type: "text",
      label: "Extra",
      required: false,
      showIf: { field: "missingField", equals: "yes" },
    } as never);

    expect(() => defineEvent(input)).toThrow(/unknown field "missingField"/);
  });

  it("rejects missing identity fields", () => {
    const input = {
      ...baseEventInput(),
      identity: { nameField: "missingName", emailField: "email" },
    };

    expect(() => defineEvent(input)).toThrow(/identity\.nameField/);
  });

  it("rejects certificate.nameField and email.emailField pointing to unknown fields", () => {
    const input = {
      ...baseEventInput(),
      actions: [
        { type: "certificate" as const, template: "default", nameField: "noSuchName" },
        { type: "email" as const, template: "certificate" as const, emailField: "noSuchEmail" },
      ],
    };

    const parsed = EventConfigSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const messages = parsed.error.issues.map((i) => i.message).join(" ");
      expect(messages).toContain("noSuchName");
      expect(messages).toContain("noSuchEmail");
    }
  });

  it("rejects window where opensAt >= closesAt or without timezone offset", () => {
    const reversed = {
      ...baseEventInput(),
      window: {
        opensAt: "2026-12-02T18:00:00+03:00",
        closesAt: "2026-12-02T12:00:00+03:00",
      },
    };
    expect(() => defineEvent(reversed)).toThrow(/window\.opensAt/);

    const noOffset = {
      ...baseEventInput(),
      window: {
        opensAt: "2026-12-02T12:00:00",
        closesAt: "2026-12-02T18:00:00+03:00",
      },
    };
    expect(EventConfigSchema.safeParse(noOffset).success).toBe(false);
  });
});
