import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell, neutralizeFormula } from "./_csv";

describe("ops/_csv", () => {
  describe("neutralizeFormula", () => {
    it("prefixes a single quote to strings starting with =, +, -, or @", () => {
      expect(neutralizeFormula("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
      expect(neutralizeFormula("+905551234567")).toBe("'+905551234567");
      expect(neutralizeFormula("-1+1")).toBe("'-1+1");
      expect(neutralizeFormula("@cmd|' /C calc'!A0")).toBe(
        "'@cmd|' /C calc'!A0"
      );
    });

    it("neutralizes leading space/tab before formula characters", () => {
      expect(neutralizeFormula("  =HYPERLINK(\"http://evil\")")).toBe(
        `'  =HYPERLINK("http://evil")`
      );
      expect(neutralizeFormula("\t=1+1")).toBe("'\t=1+1");
    });

    it("leaves safe strings and Turkish characters untouched", () => {
      expect(neutralizeFormula("Ayşe Yılmaz")).toBe("Ayşe Yılmaz");
      expect(neutralizeFormula("Örnek Üniversitesi — Öğrenci")).toBe(
        "Örnek Üniversitesi — Öğrenci"
      );
      expect(neutralizeFormula("")).toBe("");
    });
  });

  describe("escapeCsvCell", () => {
    it("quotes cells containing delimiter, quotes, or newlines and doubles quotes", () => {
      expect(escapeCsvCell("a;b")).toBe('"a;b"');
      expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
      expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
      expect(escapeCsvCell("line1\r\nline2")).toBe('"line1\r\nline2"');
    });

    it("combines formula neutralization with quoting when needed", () => {
      expect(escapeCsvCell('=CMD("calc");1')).toBe(`"'=CMD(""calc"");1"`);
    });

    it("formats booleans, arrays, numbers, null, and undefined", () => {
      expect(escapeCsvCell(true)).toBe("Evet");
      expect(escapeCsvCell(false)).toBe("Hayır");
      expect(escapeCsvCell(["ArGe", "Eğitim"])).toBe("ArGe, Eğitim");
      expect(escapeCsvCell(5)).toBe("5");
      expect(escapeCsvCell(null)).toBe("");
      expect(escapeCsvCell(undefined)).toBe("");
    });
  });

  describe("buildCsv", () => {
    it("prepends UTF-8 BOM, uses semicolon delimiter, and CRLF line endings", () => {
      const csv = buildCsv(
        ["Ad Soyad", "Not", "Üye"],
        [
          ["Özge Nur", "Çok güzel; teşekkürler", true],
          ["=BadActor", 'Say "hello"', false],
        ]
      );

      expect(csv.startsWith("\uFEFF")).toBe(true);
      expect(csv).toBe(
        '\uFEFFAd Soyad;Not;Üye\r\nÖzge Nur;"Çok güzel; teşekkürler";Evet\r\n\'=BadActor;"Say ""hello""";Hayır\r\n'
      );
    });
  });
});
