import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { renderCertificate } from "../src/core/certificate/render";

/**
 * Renders a sample certificate to out/sample.pdf for checking a template's layout.
 *
 * Usage: npx tsx scripts/render-sample.ts [template-id]   (default: "default")
 */
async function main(): Promise<void> {
  const templateId = process.argv[2] ?? "default";
  const outDir = path.join(process.cwd(), "out");
  const outFile = path.join(outDir, "sample.pdf");

  const pdfBytes = await renderCertificate(templateId, {
    fullName: "Ayşegül Şükriye Çağlayanoğlu",
    eventTitle: "Yapay Zekaya Giriş Atölyesi",
    dateLine: "02.12.2026 · Yapay Zeka Atölyeleri – Etkinlik 1",
    speaker: "Dr. Ayşe Yılmaz",
    code: "K7QX2M9PLA",
    verifyUrl: "https://example.com/v/K7QX2M9PLA",
  });

  await mkdir(outDir, { recursive: true });
  await writeFile(outFile, pdfBytes);

  console.log(
    `Rendered sample certificate (${templateId}) -> ${outFile} (${pdfBytes.byteLength} bytes)`
  );
}

main().catch((err: unknown) => {
  console.error("Failed to render sample certificate:", err);
  process.exitCode = 1;
});
