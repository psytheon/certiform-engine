import { describe, expect, it } from "vitest";
import { defineEvent } from "./schema";
import { isVisible, visibleFields } from "./visibility";
import exampleEvent from "../../../events/example";

describe("visibility", () => {
  it("treats undefined showIf as always visible", () => {
    expect(isVisible(undefined, {})).toBe(true);
  });

  it("evaluates boolean showIf for booleans and stringified booleans", () => {
    const cond = { field: "wantsMembership", equals: true as const };
    expect(isVisible(cond, { wantsMembership: true })).toBe(true);
    expect(isVisible(cond, { wantsMembership: "true" })).toBe(true);
    expect(isVisible(cond, { wantsMembership: false })).toBe(false);
    expect(isVisible(cond, { wantsMembership: "false" })).toBe(false);
    expect(isVisible(cond, {})).toBe(false);
  });

  it("evaluates string showIf strictly", () => {
    const cond = { field: "year", equals: "Diğer" };
    expect(isVisible(cond, { year: "Diğer" })).toBe(true);
    expect(isVisible(cond, { year: "1. Sınıf" })).toBe(false);
  });

  it("hides membership section fields unless wantsMembership is Evet", () => {
    const hiddenIds = visibleFields(exampleEvent, { wantsMembership: "Zaten üyeyim" }).map(
      (f) => f.id
    );
    expect(hiddenIds).not.toContain("studentNo");
    expect(hiddenIds).not.toContain("phone");
    expect(hiddenIds).not.toContain("units");
    expect(hiddenIds).not.toContain("membershipConsent");
    expect(hiddenIds).toContain("fullName");
    expect(hiddenIds).toContain("overall");

    const shownIds = visibleFields(exampleEvent, { wantsMembership: "Evet" }).map(
      (f) => f.id
    );
    expect(shownIds).toContain("studentNo");
    expect(shownIds).toContain("phone");
    expect(shownIds).toContain("units");
    expect(shownIds).toContain("membershipConsent");
  });

  it("respects field-level showIf inside a visible section", () => {
    const event = defineEvent({
      slug: "field-showif",
      title: "Field ShowIf",
      date: "2026-12-02",
      window: {
        opensAt: "2026-12-02T10:00:00+03:00",
        closesAt: "2026-12-02T12:00:00+03:00",
      },
      sections: [
        {
          id: "s1",
          title: "S1",
          fields: [
            { id: "fullName", type: "text", label: "Name", required: true },
            { id: "email", type: "email", label: "Email", required: true },
            {
              id: "role",
              type: "select",
              label: "Role",
              options: ["Student", "Other"],
              required: true,
            },
            {
              id: "otherRole",
              type: "text",
              label: "Specify",
              required: true,
              showIf: { field: "role", equals: "Other" },
            },
          ],
        },
      ],
    });

    expect(visibleFields(event, { role: "Student" }).map((f) => f.id)).not.toContain(
      "otherRole"
    );
    expect(visibleFields(event, { role: "Other" }).map((f) => f.id)).toContain(
      "otherRole"
    );
  });
});
