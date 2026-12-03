import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb, type RGB } from "pdf-lib";
import QRCode from "qrcode";

import { fitText, sanitizeForPdf } from "./fit";
import {
  isQrBox,
  isTextBox,
  parseTemplateDef,
  type QrBox,
  type TemplateDef,
  type TextBox,
} from "./layout";
import { turkishDativeSuffix } from "./turkish";

export type CertificateData = {
  fullName: string;
  eventTitle: string;
  dateLine: string;
  /** Event speaker (e.g. "Dr. Ayşe Yılmaz"); drawn by a template's `speaker` field. */
  speaker?: string;
  code: string;
  verifyUrl: string;
};

export type RenderCertificateOptions = {
  templatesDir?: string;
};

type BackgroundKind = "png" | "jpg" | "pdf";

type CachedTemplate = {
  def: TemplateDef;
  backgroundBytes: Uint8Array | null;
  backgroundKind: BackgroundKind | null;
};

const TEMPLATE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const TARGET_IMAGE_PAGE_HEIGHT = 600;
const LINE_HEIGHT_RATIO = 1.22;
const DEFAULT_QR_COLOR = "#0B1F4B";

const CLASSIC_BG = "#FBFAF7";
const CLASSIC_NAVY = "#0B1F4B";
const CLASSIC_ORANGE = "#E8692E";

// Module-level caches for parsed template definitions, background files, and font bytes.
const templateCache = new Map<string, CachedTemplate>();
const fontBytesCache = new Map<string, Uint8Array>();

/**
 * Clears cached template definitions, background buffers, and font buffers.
 */
export function clearCertificateCache(): void {
  templateCache.clear();
  fontBytesCache.clear();
}

/**
 * Parses a #RRGGBB color string into a pdf-lib RGB color.
 */
export function parseHexColor(hex: string): RGB {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
    throw new Error(`Invalid hex color "${hex}" (expected #RRGGBB)`);
  }
  const r = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const g = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const b = Number.parseInt(hex.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

/**
 * Ensures a resolved file path does not escape its expected base directory.
 */
function resolveWithin(baseDir: string, relativePath: string, label: string): string {
  const base = path.resolve(baseDir);
  const resolved = path.resolve(base, relativePath);
  const rel = path.relative(base, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`${label} path "${relativePath}" escapes base directory`);
  }
  return resolved;
}

function detectBackgroundKind(filePath: string): BackgroundKind {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "png";
  if (ext === ".jpg" || ext === ".jpeg") return "jpg";
  if (ext === ".pdf") return "pdf";
  throw new Error(
    `Unsupported certificate background extension "${ext}" (expected .png, .jpg, .jpeg, or .pdf)`
  );
}

async function loadTemplate(
  templateId: string,
  templatesDir: string
): Promise<CachedTemplate> {
  if (!TEMPLATE_ID_REGEX.test(templateId)) {
    throw new Error(`Invalid templateId "${templateId}"`);
  }

  const resolvedTemplatesDir = path.resolve(templatesDir);
  const cacheKey = `${resolvedTemplatesDir}::${templateId}`;
  const cached = templateCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const templateDir = resolveWithin(resolvedTemplatesDir, templateId, "Template");
  const jsonPath = path.join(templateDir, "template.json");
  const rawJson = await readFile(jsonPath, "utf8");
  const def = parseTemplateDef(JSON.parse(rawJson) as unknown);

  let backgroundBytes: Uint8Array | null = null;
  let backgroundKind: BackgroundKind | null = null;

  if (def.background?.file) {
    const bgPath = resolveWithin(templateDir, def.background.file, "Background");
    backgroundKind = detectBackgroundKind(bgPath);
    const buf = await readFile(bgPath);
    backgroundBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  const entry: CachedTemplate = { def, backgroundBytes, backgroundKind };
  templateCache.set(cacheKey, entry);
  return entry;
}

async function loadFontBytes(
  templatesDir: string,
  relativeFontPath: string
): Promise<Uint8Array> {
  const fontPath = resolveWithin(templatesDir, relativeFontPath, "Font");
  const cached = fontBytesCache.get(fontPath);
  if (cached) {
    return cached;
  }
  const buf = await readFile(fontPath);
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  fontBytesCache.set(fontPath, bytes);
  return bytes;
}

/**
 * Draws the built-in "classic" vector certificate frame and ornaments
 * when rendering a template without a raster/PDF background.
 */
function drawClassicDecoration(page: PDFPage, pageW: number, pageH: number): void {
  const scale = pageH / 600;
  const bgColor = parseHexColor(CLASSIC_BG);
  const navy = parseHexColor(CLASSIC_NAVY);
  const orange = parseHexColor(CLASSIC_ORANGE);

  // Off-white paper background
  page.drawRectangle({
    x: 0,
    y: 0,
    width: pageW,
    height: pageH,
    color: bgColor,
  });

  // Subtle inner hairline perimeter frame
  const frameInset = pageH * 0.044;
  page.drawRectangle({
    x: frameInset,
    y: frameInset,
    width: pageW - frameInset * 2,
    height: pageH - frameInset * 2,
    borderColor: navy,
    borderWidth: 0.6 * scale,
    borderOpacity: 0.22,
  });

  // Helper to draw an L-shaped corner bracket at all 4 corners
  const drawCornerBrackets = (
    inset: number,
    arm: number,
    thickness: number,
    color: RGB
  ) => {
    const left = inset;
    const right = pageW - inset;
    const bottom = inset;
    const top = pageH - inset;

    // Top-left
    page.drawLine({ start: { x: left, y: top }, end: { x: left + arm, y: top }, thickness, color });
    page.drawLine({ start: { x: left, y: top }, end: { x: left, y: top - arm }, thickness, color });

    // Top-right
    page.drawLine({ start: { x: right, y: top }, end: { x: right - arm, y: top }, thickness, color });
    page.drawLine({ start: { x: right, y: top }, end: { x: right, y: top - arm }, thickness, color });

    // Bottom-left
    page.drawLine({ start: { x: left, y: bottom }, end: { x: left + arm, y: bottom }, thickness, color });
    page.drawLine({ start: { x: left, y: bottom }, end: { x: left, y: bottom + arm }, thickness, color });

    // Bottom-right
    page.drawLine({ start: { x: right, y: bottom }, end: { x: right - arm, y: bottom }, thickness, color });
    page.drawLine({ start: { x: right, y: bottom }, end: { x: right, y: bottom + arm }, thickness, color });
  };

  // Outer navy corner brackets + nested orange corner accents
  drawCornerBrackets(pageH * 0.036, pageH * 0.105, 1.8 * scale, navy);
  drawCornerBrackets(pageH * 0.050, pageH * 0.070, 1.1 * scale, orange);

  // Centered thin orange divider with a small center diamond (y = 0.340 from top)
  const dividerY = pageH * (1 - 0.34);
  const centerX = pageW / 2;
  const halfSpan = pageW * 0.145;
  const centerGap = pageH * 0.018;
  const diamondRadius = 3.6 * scale;

  page.drawLine({
    start: { x: centerX - halfSpan, y: dividerY },
    end: { x: centerX - centerGap, y: dividerY },
    thickness: 1.1 * scale,
    color: orange,
  });
  page.drawLine({
    start: { x: centerX + centerGap, y: dividerY },
    end: { x: centerX + halfSpan, y: dividerY },
    thickness: 1.1 * scale,
    color: orange,
  });
  page.drawSvgPath(
    `M 0 ${-diamondRadius} L ${diamondRadius} 0 L 0 ${diamondRadius} L ${-diamondRadius} 0 Z`,
    {
      x: centerX,
      y: dividerY,
      color: orange,
    }
  );

  // Signature lines above left ("Topluluk Başkanı") and right ("Akademik Danışman") labels
  const sigLineY = pageH * (1 - 0.835);
  const sigThickness = 0.9 * scale;
  page.drawLine({
    start: { x: pageW * 0.21, y: sigLineY },
    end: { x: pageW * 0.39, y: sigLineY },
    thickness: sigThickness,
    color: navy,
    opacity: 0.7,
  });
  page.drawLine({
    start: { x: pageW * 0.61, y: sigLineY },
    end: { x: pageW * 0.79, y: sigLineY },
    thickness: sigThickness,
    color: navy,
    opacity: 0.7,
  });
}

function measureWithTracking(
  font: PDFFont,
  text: string,
  size: number,
  trackingPt: number
): number {
  if (trackingPt <= 0 || text.length <= 1) {
    return font.widthOfTextAtSize(text, size);
  }
  const chars = Array.from(text);
  let width = 0;
  for (let i = 0; i < chars.length; i += 1) {
    width += font.widthOfTextAtSize(chars[i], size);
    if (i < chars.length - 1) {
      width += trackingPt;
    }
  }
  return width;
}

function drawTextWithTracking(
  page: PDFPage,
  font: PDFFont,
  text: string,
  x: number,
  y: number,
  size: number,
  color: RGB,
  trackingPt: number
): void {
  if (trackingPt <= 0 || text.length <= 1) {
    page.drawText(text, { x, y, size, font, color });
    return;
  }
  let cursorX = x;
  for (const ch of Array.from(text)) {
    page.drawText(ch, { x: cursorX, y, size, font, color });
    cursorX += font.widthOfTextAtSize(ch, size) + trackingPt;
  }
}

function drawTextBox(
  page: PDFPage,
  text: string,
  box: TextBox,
  fonts: Map<string, PDFFont>,
  pageW: number,
  pageH: number
): void {
  const font = fonts.get(box.font);
  if (!font) {
    throw new Error(`Font "${box.font}" was not embedded for template`);
  }

  const trackingPt = (box.letterSpacing ?? 0) * (pageH / 1000);
  const measure = (candidate: string, size: number) =>
    measureWithTracking(font, candidate, size, trackingPt);

  const { size, lines } = fitText(text, box, pageW, pageH, measure);
  if (lines.length === 0) {
    return;
  }

  const boxX = box.x * pageW;
  const boxW = box.w * pageW;
  const boxH = box.h * pageH;
  const boxTopPdfY = pageH - box.y * pageH;
  const boxBottomPdfY = boxTopPdfY - boxH;
  const boxCenterY = boxBottomPdfY + boxH / 2;

  const ascent = font.heightAtSize(size, { descender: false });
  const fullHeight = font.heightAtSize(size, { descender: true });
  const descent = Math.max(0, fullHeight - ascent);
  const lineStep = size * LINE_HEIGHT_RATIO;

  // Vertically center the visual glyph block (top of first line to bottom of last line) inside the box.
  const firstBaselineY =
    boxCenterY + ((lines.length - 1) * lineStep + descent - ascent) / 2;

  const color = parseHexColor(box.color);

  lines.forEach((line, index) => {
    const lineWidth = measure(line, size);
    let drawX = boxX;
    if (box.align === "center") {
      drawX = boxX + (boxW - lineWidth) / 2;
    } else if (box.align === "right") {
      drawX = boxX + boxW - lineWidth;
    }
    const baselineY = firstBaselineY - index * lineStep;
    drawTextWithTracking(page, font, line, drawX, baselineY, size, color, trackingPt);
  });
}

async function drawQrBox(
  pdfDoc: PDFDocument,
  page: PDFPage,
  verifyUrl: string,
  box: QrBox,
  pageW: number,
  pageH: number
): Promise<void> {
  const cleanedUrl = verifyUrl
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .trim();
  if (cleanedUrl.length === 0) {
    return;
  }

  const qrSide = box.size * pageH;
  const qrX = box.x * pageW;
  const qrPdfY = pageH - box.y * pageH - qrSide;

  const darkColor = box.color ?? DEFAULT_QR_COLOR;
  // Validate color format eagerly
  parseHexColor(darkColor);

  const qrPng = await QRCode.toBuffer(cleanedUrl, {
    type: "png",
    margin: 1,
    errorCorrectionLevel: "M",
    width: Math.max(256, Math.ceil(qrSide * 4)),
    color: {
      dark: darkColor,
      light: "#FFFFFF",
    },
  });

  const qrImage = await pdfDoc.embedPng(qrPng);
  page.drawImage(qrImage, {
    x: qrX,
    y: qrPdfY,
    width: qrSide,
    height: qrSide,
  });
}

/**
 * Renders a participation certificate PDF as a Uint8Array using the specified template.
 */
export async function renderCertificate(
  templateId: string,
  data: CertificateData,
  opts?: RenderCertificateOptions
): Promise<Uint8Array> {
  const templatesDir = opts?.templatesDir ?? path.join(process.cwd(), "templates");
  const { def, backgroundBytes, backgroundKind } = await loadTemplate(
    templateId,
    templatesDir
  );

  const pdfDoc = await PDFDocument.create({ updateMetadata: false });
  pdfDoc.registerFontkit(fontkit);

  const safeName = sanitizeForPdf(data.fullName);
  pdfDoc.setTitle(`Katılım Sertifikası - ${safeName}`);
  pdfDoc.setProducer("certiform");
  pdfDoc.setCreator("certiform");

  // Create page & draw background (or vector placeholder decoration)
  let page: PDFPage;
  let pageW: number;
  let pageH: number;

  if (backgroundBytes && backgroundKind === "png") {
    const img = await pdfDoc.embedPng(backgroundBytes);
    pageH = TARGET_IMAGE_PAGE_HEIGHT;
    pageW = Math.round((img.width / img.height) * pageH * 1000) / 1000;
    page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(img, { x: 0, y: 0, width: pageW, height: pageH });
  } else if (backgroundBytes && backgroundKind === "jpg") {
    const img = await pdfDoc.embedJpg(backgroundBytes);
    pageH = TARGET_IMAGE_PAGE_HEIGHT;
    pageW = Math.round((img.width / img.height) * pageH * 1000) / 1000;
    page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(img, { x: 0, y: 0, width: pageW, height: pageH });
  } else if (backgroundBytes && backgroundKind === "pdf") {
    const [embeddedPage] = await pdfDoc.embedPdf(backgroundBytes, [0]);
    pageW = embeddedPage.width;
    pageH = embeddedPage.height;
    page = pdfDoc.addPage([pageW, pageH]);
    page.drawPage(embeddedPage, { x: 0, y: 0, width: pageW, height: pageH });
  } else {
    pageW = def.page.width;
    pageH = def.page.height;
    page = pdfDoc.addPage([pageW, pageH]);
    if (def.decorate === "classic") {
      drawClassicDecoration(page, pageW, pageH);
    }
  }

  // Embed template fonts with subsetting enabled
  const embeddedFonts = new Map<string, PDFFont>();
  for (const [fontKey, relativeFontPath] of Object.entries(def.fonts)) {
    const bytes = await loadFontBytes(templatesDir, relativeFontPath);
    const embedded = await pdfDoc.embedFont(bytes, { subset: true });
    embeddedFonts.set(fontKey, embedded);
  }

  // Static texts are drawn on top of any background (vector placeholder or raster art),
  // so fixed wording stays crisp and editable instead of being baked into the image.
  if (def.staticTexts) {
    for (const staticText of def.staticTexts) {
      drawTextBox(page, staticText.text, staticText, embeddedFonts, pageW, pageH);
    }
  }

  // Dynamic text fields
  const textValues: Record<string, string> = {
    fullName: safeName,
    eventTitle: sanitizeForPdf(data.eventTitle),
    dateLine: sanitizeForPdf(data.dateLine),
    verifyCode: sanitizeForPdf(data.code),
    speaker: sanitizeForPdf(data.speaker ?? ""),
  };

  const placeholders: Record<string, string> = {
    fullName: textValues.fullName,
    fullNameDative: turkishDativeSuffix(textValues.fullName),
    eventTitle: textValues.eventTitle,
    dateLine: textValues.dateLine,
    code: textValues.verifyCode,
    speaker: textValues.speaker,
  };

  for (const [fieldKey, fieldBox] of Object.entries(def.fields)) {
    if (!isTextBox(fieldBox)) continue;
    const value = textValues[fieldKey];
    if (fieldBox.template !== undefined) {
      // Skip a pattern for a standard field whose value is empty (no stray quotes).
      if (value !== undefined && value.length === 0) continue;
      const text = fieldBox.template.replace(
        /\{(\w+)\}/g,
        (match, key: string) => placeholders[key] ?? match
      );
      drawTextBox(page, text, fieldBox, embeddedFonts, pageW, pageH);
    } else if (value !== undefined && value.length > 0) {
      drawTextBox(page, value, fieldBox, embeddedFonts, pageW, pageH);
    }
  }

  // Verification QR code
  const qrBox = def.fields.verifyQr;
  if (isQrBox(qrBox)) {
    await drawQrBox(pdfDoc, page, data.verifyUrl, qrBox, pageW, pageH);
  }

  return pdfDoc.save();
}
