import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PDFDocument, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { fitText, sanitizeForPdf, trLower, trUpper } from "./fit";
import { parseTemplateDef, type TextBox } from "./layout";
import { clearCertificateCache, renderCertificate } from "./render";

// Deterministic monospaced measure: each character is 0.6 * fontSize wide.
const monoMeasure = (text: string, size: number) =>
  Array.from(text).length * size * 0.6;

function makeBox(overrides: Partial<TextBox> = {}): TextBox {
  return {
    kind: "text",
    x: 0.1,
    y: 0.4,
    w: 0.5,
    h: 0.2,
    font: "serifRegular",
    size: 40,
    minSize: 20,
    color: "#0B1F4B",
    align: "center",
    maxLines: 1,
    ...overrides,
  };
}

describe("Turkish casing and PDF text sanitization", () => {
  it("converts Turkish strings accurately with trUpper and trLower", () => {
    expect(trUpper("istanbul ılık")).toBe("İSTANBUL ILIK");
    expect(trLower("İSTANBUL ILIK")).toBe("istanbul ılık");
    expect(trUpper("ğüşöçıi")).toBe("ĞÜŞÖÇIİ");
  });

  it("sanitizes control characters, collapses whitespace, and enforces 120-char max", () => {
    expect(sanitizeForPdf("  Ayşe\x00\x07\n\t  Yılmaz\r\n  ")).toBe("Ayşe Yılmaz");
    const longInput = "A".repeat(150);
    expect(sanitizeForPdf(longInput)).toHaveLength(120);
  });
});

describe("fitText", () => {
  it("keeps single line at max size when it fits", () => {
    // pageW=1000, boxW=500, size=40 -> 10 chars * 40 * 0.6 = 240 <= 500
    const res = fitText("Kısa Metin", makeBox(), 1000, 1000, monoMeasure);
    expect(res.lines).toEqual(["Kısa Metin"]);
    expect(res.size).toBe(40);
  });

  it("shrinks single line in 0.5pt steps down to minSize", () => {
    // boxW = 300. 15 chars -> at size s, width = 15 * 0.6 * s = 9 * s.
    // Fits at s = 33 (297 <= 300), fails at 33.5 (301.5 > 300).
    const box = makeBox({ w: 0.3, size: 40, minSize: 20, maxLines: 1 });
    const res = fitText("123456789012345", box, 1000, 1000, monoMeasure);
    expect(res.lines).toEqual(["123456789012345"]);
    expect(res.size).toBe(33);
  });

  it("wraps into multiple lines when single-line minSize still overflows and maxLines > 1", () => {
    // boxW = 240, minSize = 20 (single line 35 chars -> 35*20*0.6 = 420 > 240).
    // Two lines of ~17 chars at size 22 -> 17*22*0.6 = 224.4 <= 240.
    const box = makeBox({ w: 0.24, h: 0.2, size: 30, minSize: 18, maxLines: 2 });
    const res = fitText(
      "Makine Öğrenmesi ve Yapay Zeka",
      box,
      1000,
      1000,
      monoMeasure
    );
    expect(res.lines.length).toBe(2);
    for (const line of res.lines) {
      expect(monoMeasure(line, res.size)).toBeLessThanOrEqual(240);
    }
    expect(res.size).toBeGreaterThanOrEqual(18);
  });

  it("ellipsizes as last resort when text exceeds maxLines even at minSize", () => {
    const box = makeBox({ w: 0.15, size: 30, minSize: 20, maxLines: 1 });
    const res = fitText(
      "Çok Uzun Bir Katılımcı İsmi ve Unvanı",
      box,
      1000,
      1000,
      monoMeasure
    );
    expect(res.size).toBe(20);
    expect(res.lines).toHaveLength(1);
    expect(res.lines[0].endsWith("…")).toBe(true);
    expect(monoMeasure(res.lines[0], res.size)).toBeLessThanOrEqual(150);
  });

  it("ellipsizes the final line on multi-line overflow", () => {
    const box = makeBox({ w: 0.14, h: 0.2, size: 24, minSize: 20, maxLines: 2 });
    const res = fitText(
      "Yapay Zeka ve Makine Öğrenmesi Hakkında Çok Uzun Bir Etkinlik Başlığı",
      box,
      1000,
      1000,
      monoMeasure
    );
    expect(res.size).toBe(20);
    expect(res.lines).toHaveLength(2);
    expect(res.lines[1].endsWith("…")).toBe(true);
    for (const line of res.lines) {
      expect(monoMeasure(line, res.size)).toBeLessThanOrEqual(140);
    }
  });

  it("applies Turkish uppercase when box.uppercase is true", () => {
    const res = fitText(
      "istanbul ılık",
      makeBox({ uppercase: true }),
      1000,
      1000,
      monoMeasure
    );
    expect(res.lines).toEqual(["İSTANBUL ILIK"]);
  });
});

describe("parseTemplateDef", () => {
  it("rejects templates referencing an unknown font key", () => {
    expect(() =>
      parseTemplateDef({
        id: "bad",
        page: { width: 900, height: 600 },
        fonts: { body: "_fonts/Lato-Regular.ttf" },
        fields: {
          fullName: {
            kind: "text",
            x: 0.1,
            y: 0.4,
            w: 0.8,
            h: 0.1,
            font: "missingFont",
            size: 50,
            minSize: 20,
            color: "#0B1F4B",
            align: "center",
            maxLines: 1,
          },
        },
      })
    ).toThrow(/Unknown font key/);
  });
});

describe("renderCertificate", () => {
  it("renders the default template with Turkish characters and 3:2 landscape ratio", async () => {
    const pdfBytes = await renderCertificate("default", {
      fullName: "Ayşegül Şükriye Çağlayanoğlu",
      eventTitle:
        "Yapay Zekaya Giriş Atölyesi",
      dateLine: "02.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 1",
      code: "K7QX2M9PLA",
      verifyUrl: "https://example.com/v/K7QX2M9PLA",
    });

    // Starts with PDF header "%PDF"
    const header = Buffer.from(pdfBytes.subarray(0, 4)).toString("ascii");
    expect(header).toBe("%PDF");

    // Valid PDF loadable by pdf-lib (preserve original saved metadata)
    const doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe(
      "Katılım Sertifikası - Ayşegül Şükriye Çağlayanoğlu"
    );
    expect(doc.getProducer()).toBe("certiform");

    const page = doc.getPage(0);
    const { width, height } = page.getSize();
    const aspectRatio = width / height;
    expect(aspectRatio).toBeGreaterThanOrEqual(1.49);
    expect(aspectRatio).toBeLessThanOrEqual(1.51);
  });

  it("draws the speaker column of the default template only when a speaker is given", async () => {
    const base = {
      fullName: "Ayşegül Şükriye Çağlayanoğlu",
      eventTitle: "Makine Öğrenmesinin Temelleri",
      dateLine: "04.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 2",
      code: "K7QX2M9PLA",
      verifyUrl: "https://example.com/v/K7QX2M9PLA",
    };
    const withSpeaker = await renderCertificate("default", {
      ...base,
      speaker: "Dr. Ayşe Yılmaz",
    });
    const without = await renderCertificate("default", base);

    expect(Buffer.from(withSpeaker.subarray(0, 4)).toString("ascii")).toBe("%PDF");
    expect(withSpeaker.byteLength).toBeGreaterThan(without.byteLength);
  });

  it("scales PNG backgrounds to 600pt height while keeping aspect ratio and supports PDF backgrounds", async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "certiform-tpl-"));
    try {
      const repoFontsDir = path.join(process.cwd(), "templates", "_fonts");
      const tmpFontsDir = path.join(tmpRoot, "_fonts");
      await mkdir(tmpFontsDir, { recursive: true });

      // Copy one real static TTF font for the temporary templates
      const { copyFile } = await import("node:fs/promises");
      await copyFile(
        path.join(repoFontsDir, "Lato-Regular.ttf"),
        path.join(tmpFontsDir, "Lato-Regular.ttf")
      );

      // 1) PNG background template (using a square PNG -> expected 600x600 pt)
      const pngDir = path.join(tmpRoot, "png-tpl");
      await mkdir(pngDir, { recursive: true });
      const pngBuf = await QRCode.toBuffer("bg", { type: "png", width: 300 });
      await writeFile(path.join(pngDir, "bg.png"), pngBuf);
      await writeFile(
        path.join(pngDir, "template.json"),
        JSON.stringify({
          id: "png-tpl",
          background: { file: "bg.png" },
          page: { width: 900, height: 600 },
          fonts: { body: "_fonts/Lato-Regular.ttf" },
          fields: {
            fullName: {
              kind: "text",
              x: 0.1,
              y: 0.45,
              w: 0.8,
              h: 0.1,
              font: "body",
              size: 48,
              minSize: 20,
              color: "#0B1F4B",
              align: "center",
              maxLines: 1,
            },
          },
        })
      );

      clearCertificateCache();
      const pngCertBytes = await renderCertificate(
        "png-tpl",
        {
          fullName: "İsmail Çetin",
          eventTitle: "Test",
          dateLine: "01.12.2026",
          code: "ABC1234567",
          verifyUrl: "https://example.com/v/ABC1234567",
        },
        { templatesDir: tmpRoot }
      );
      const pngDoc = await PDFDocument.load(pngCertBytes);
      const pngSize = pngDoc.getPage(0).getSize();
      expect(pngSize.height).toBeCloseTo(600, 1);
      expect(pngSize.width).toBeCloseTo(600, 1);

      // 2) PDF background template (custom 750x500 pt -> preserved as 750x500 pt)
      const pdfDir = path.join(tmpRoot, "pdf-tpl");
      await mkdir(pdfDir, { recursive: true });
      const bgPdf = await PDFDocument.create();
      const bgPage = bgPdf.addPage([750, 500]);
      bgPage.drawRectangle({
        x: 0,
        y: 0,
        width: 750,
        height: 500,
        color: rgb(0.98, 0.98, 0.96),
      });
      await writeFile(path.join(pdfDir, "bg.pdf"), await bgPdf.save());
      await writeFile(
        path.join(pdfDir, "template.json"),
        JSON.stringify({
          id: "pdf-tpl",
          background: { file: "bg.pdf" },
          page: { width: 900, height: 600 },
          fonts: { body: "_fonts/Lato-Regular.ttf" },
          fields: {
            fullName: {
              kind: "text",
              x: 0.1,
              y: 0.45,
              w: 0.8,
              h: 0.1,
              font: "body",
              size: 48,
              minSize: 20,
              color: "#0B1F4B",
              align: "center",
              maxLines: 1,
            },
          },
        })
      );

      const pdfCertBytes = await renderCertificate(
        "pdf-tpl",
        {
          fullName: "Özge Nur Şahin",
          eventTitle: "Test",
          dateLine: "01.12.2026",
          code: "XYZ9876543",
          verifyUrl: "https://example.com/v/XYZ9876543",
        },
        { templatesDir: tmpRoot }
      );
      const pdfDocLoaded = await PDFDocument.load(pdfCertBytes);
      const pdfSize = pdfDocLoaded.getPage(0).getSize();
      expect(pdfSize.width).toBeCloseTo(750, 1);
      expect(pdfSize.height).toBeCloseTo(500, 1);
    } finally {
      clearCertificateCache();
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
