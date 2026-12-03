import type { NextRequest } from "next/server";
import { getEvent } from "@/app/_lib/events";
import { CERT_CODE_REGEX } from "@/app/_lib/security";
import { renderCertificate } from "@/core/certificate/render";
import { getCertificateByCode } from "@/server/db";
import { getEnv } from "@/server/env";
import { formatDateLine } from "@/server/pipeline";
import { siteConfig } from "@/site.config";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<Response> {
  try {
    const { code: rawCode } = await context.params;
    const code = rawCode.trim();

    if (!CERT_CODE_REGEX.test(code)) {
      return Response.json(
        { error: "Geçersiz sertifika kodu." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const certificate = await getCertificateByCode(code);
    if (!certificate) {
      return Response.json(
        { error: "Sertifika bulunamadı." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const event = getEvent(certificate.event_slug);
    if (!event) {
      return Response.json(
        { error: "Etkinlik bulunamadı." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const certAction = event.actions.find(
      (action) => action.type === "certificate"
    );
    const templateId =
      certAction?.type === "certificate" ? certAction.template : "default";

    const baseUrl = getEnv().PUBLIC_BASE_URL.replace(/\/+$/, "");
    const verifyUrl = `${baseUrl}/v/${encodeURIComponent(certificate.code)}`;

    const pdfBytes = await renderCertificate(templateId, {
      fullName: certificate.full_name,
      eventTitle: event.title,
      dateLine: formatDateLine(event),
      speaker: event.speaker,
      code: certificate.code,
      verifyUrl,
    });

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${siteConfig.certificateFilePrefix}-${certificate.code}.pdf"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("[api/cert] Failed to render certificate PDF:", error);
    return Response.json(
      { error: "Sertifika oluşturulurken bir hata oluştu." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
