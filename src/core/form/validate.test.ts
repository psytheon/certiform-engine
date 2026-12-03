import { describe, expect, it } from "vitest";
import { parseSubmission } from "./validate";
import exampleEvent from "../../../events/example";

function validBaseRaw(): Record<string, unknown> {
  return {
    fullName: "Özge Nur Yılmaz",
    email: "Emre.Yilmaz@Example.COM",
    department: "Yazılım Mühendisliği",
    year: "3. Sınıf",
    kvkkConsent: true,
    wantsMembership: "Hayır",
    overall: 5,
    content: 4,
  };
}

describe("parseSubmission", () => {
  it("succeeds when membership section is hidden (wantsMembership = Hayır) without membership fields", () => {
    const result = parseSubmission(exampleEvent, validBaseRaw());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.fullName).toBe("Özge Nur Yılmaz");
      expect(result.data.email).toBe("emre.yilmaz@example.com");
      expect(result.data.wantsMembership).toBe("Hayır");
      expect(result.data.studentNo).toBeUndefined();
      expect(result.data.phone).toBeUndefined();
      expect(result.data.units).toBeUndefined();
    }
  });

  it("requires membership fields when wantsMembership is Evet", () => {
    const missingMembership = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      wantsMembership: "Evet",
    });
    expect(missingMembership.ok).toBe(false);
    if (!missingMembership.ok) {
      expect(missingMembership.errors.studentNo).toBeTruthy();
      expect(missingMembership.errors.phone).toBeTruthy();
      expect(missingMembership.errors.units).toBeTruthy();
      expect(missingMembership.errors.membershipConsent).toBeTruthy();
    }

    const withMembership = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      wantsMembership: "Evet",
      studentNo: " 210290001 ",
      phone: "0555 111 22 33",
      units: ["ArGe", "Eğitim"],
      membershipConsent: "true",
      overall: "5",
      content: "4",
    });
    expect(withMembership.ok).toBe(true);
    if (withMembership.ok) {
      expect(withMembership.data.wantsMembership).toBe("Evet");
      expect(withMembership.data.studentNo).toBe("210290001");
      expect(withMembership.data.units).toEqual(["ArGe", "Eğitim"]);
      expect(withMembership.data.membershipConsent).toBe(true);
      expect(withMembership.data.overall).toBe(5);
    }
  });

  it("reports Turkish errors for missing required fields", () => {
    const result = parseSubmission(exampleEvent, {});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.fullName).toMatch(/zorunludur/i);
      expect(result.errors.email).toMatch(/zorunludur/i);
      expect(result.errors.department).toMatch(/zorunludur/i);
      expect(result.errors.year).toMatch(/zorunludur/i);
      expect(result.errors.kvkkConsent).toMatch(/onay/i);
      expect(result.errors.wantsMembership).toMatch(/zorunludur/i);
      expect(result.errors.overall).toMatch(/zorunludur/i);
    }
  });

  it("rejects consent = false when required", () => {
    const result = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      kvkkConsent: false,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.kvkkConsent).toBeTruthy();
    }
  });

  it("lowercases emails and rejects invalid email formats", () => {
    const ok = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      email: "  Ali.VELI@Ornek.EDU.TR  ",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.email).toBe("ali.veli@ornek.edu.tr");
    }

    const bad = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      email: "not-an-email",
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.email).toMatch(/e-posta/i);
    }
  });

  it("trims strings and strips control characters (preserving newlines only in textarea)", () => {
    const result = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      fullName: "  Ayşe\u0000\u0007\nKaya\u007F\u0085  ",
      liked: "  Satır 1\r\nSatır 2\u0000\u009F  ",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.fullName).toBe("AyşeKaya");
      expect(result.data.liked).toBe("Satır 1\nSatır 2");
    }
  });

  it("rejects invalid select and multiselect options", () => {
    const badSelect = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      year: "9. Sınıf",
    });
    expect(badSelect.ok).toBe(false);
    if (!badSelect.ok) {
      expect(badSelect.errors.year).toMatch(/seçenek/i);
    }

    const badMulti = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      wantsMembership: "Evet",
      studentNo: "123456",
      phone: "05550000000",
      units: ["ArGe", "GeçersizBirim"],
      membershipConsent: true,
    });
    expect(badMulti.ok).toBe(false);
    if (!badMulti.ok) {
      expect(badMulti.errors.units).toMatch(/seçenek/i);
    }
  });

  it("rejects out-of-range or non-integer ratings", () => {
    const outOfRange = parseSubmission(exampleEvent, {
      ...validBaseRaw(),
      overall: 6,
      content: 3.5,
    });
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) {
      expect(outOfRange.errors.overall).toMatch(/en fazla 5/i);
      expect(outOfRange.errors.content).toMatch(/tam sayı/i);
    }
  });
});
