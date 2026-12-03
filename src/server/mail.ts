import nodemailer, { type Transporter } from "nodemailer";
import type { EventConfig } from "@/core/config/schema";
import { siteConfig } from "@/site.config";
import { getEnv } from "./env";

export interface SendCertificateEmailParams {
  to: string;
  fullName: string;
  event: EventConfig;
  code: string;
  verifyUrl: string;
  pdf: Uint8Array;
}

export interface SendThanksEmailParams {
  to: string;
  fullName: string;
  event: EventConfig;
}

let transport: Transporter | null = null;

function getTransport(): Transporter {
  if (!transport) {
    const env = getEnv();
    transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      pool: true,
      maxConnections: 2,
      auth: {
        user: env.GMAIL_USER,
        pass: env.GMAIL_APP_PASSWORD,
      },
    });
  }
  return transport;
}

/**
 * Escapes HTML special characters to prevent markup injection in email templates.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function formatFromHeader(fromName: string, gmailUser: string): string {
  const safeName = sanitizeHeaderValue(fromName).replace(/"/g, "");
  return `"${safeName}" <${gmailUser}>`;
}

function buildEmailCardHtml(options: {
  badge: string;
  heading: string;
  greeting: string;
  bodyParagraphs: string[];
  codeBox?: { label: string; code: string };
  cta?: { label: string; href: string };
  footerNote: string;
}): string {
  const paragraphsHtml = options.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#1F2937;">${p}</p>`
    )
    .join("");

  const codeBoxHtml = options.codeBox
    ? `<div style="margin:20px 0;padding:14px 18px;background-color:#F3F6FA;border-left:4px solid #E8692E;border-radius:6px;">
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#4B5563;margin-bottom:4px;">${options.codeBox.label}</div>
        <div style="font-family:Consolas,Menlo,Monaco,monospace;font-size:20px;font-weight:700;letter-spacing:0.12em;color:#0B1F4B;">${options.codeBox.code}</div>
      </div>`
    : "";

  const ctaHtml = options.cta
    ? `<div style="margin:24px 0 8px 0;">
        <a href="${options.cta.href}" style="display:inline-block;padding:12px 22px;background-color:#E8692E;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;border-radius:6px;">${options.cta.label}</a>
      </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:24px 12px;background-color:#F4F6F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;margin:0 auto;background-color:#FFFFFF;border-radius:10px;overflow:hidden;border:1px solid #E5E7EB;">
    <tr>
      <td style="background-color:#0B1F4B;padding:24px 28px;border-bottom:4px solid #E8692E;">
        <div style="font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#E8692E;margin-bottom:6px;">${options.badge}</div>
        <h1 style="margin:0;font-size:20px;line-height:1.35;color:#FFFFFF;font-weight:700;">${options.heading}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 16px 0;font-size:16px;font-weight:600;color:#0B1F4B;">${options.greeting}</p>
        ${paragraphsHtml}
        ${codeBoxHtml}
        ${ctaHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background-color:#F9FAFB;border-top:1px solid #E5E7EB;font-size:12px;line-height:1.5;color:#6B7280;">
        ${options.footerNote}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Sends a Turkish participation certificate email with the PDF attached.
 */
export async function sendCertificateEmail(
  params: SendCertificateEmailParams
): Promise<void> {
  const env = getEnv();
  const mailer = getTransport();

  const safeName = escapeHtml(params.fullName);
  const safeTitle = escapeHtml(params.event.title);
  const safeCode = escapeHtml(params.code);
  const safeVerifyUrl = escapeHtml(params.verifyUrl);
  const downloadUrl = `${new URL(params.verifyUrl).origin}/api/cert/${encodeURIComponent(params.code)}`;
  const safeDownloadUrl = escapeHtml(downloadUrl);
  const safeFromName = escapeHtml(env.MAIL_FROM_NAME);

  const html = buildEmailCardHtml({
    badge: safeFromName,
    heading: safeTitle,
    greeting: `Merhaba ${safeName},`,
    bodyParagraphs: [
      `<strong>${safeTitle}</strong> etkinliğine katılımın için teşekkür ederiz.`,
      "Katılım sertifikan bu e-postanın ekinde PDF olarak yer alıyor. Aşağıdaki butondan da dilediğin zaman indirebilirsin.",
      "Sertifikan düzenlendiği anda geçerlidir, ayrıca onaylaman gerekmez. Sertifikadaki kod ve QR, sertifikanı gören kişilerin (örneğin bir işveren) gerçekliğini kontrol edebilmesi içindir.",
    ],
    codeBox: {
      label: "Sertifika Kodu",
      code: safeCode,
    },
    cta: {
      label: "Sertifikayı İndir (PDF)",
      href: safeDownloadUrl,
    },
    footerNote: `Sertifikanın herkese açık doğrulama sayfası: <a href="${safeVerifyUrl}" style="color:#0B1F4B;">${safeVerifyUrl}</a>`,
  });

  const text = [
    `Merhaba ${params.fullName},`,
    "",
    `"${params.event.title}" etkinliğine katılımın için teşekkür ederiz.`,
    "Katılım sertifikan bu e-postanın ekinde PDF olarak gönderilmiştir.",
    `İndirme bağlantısı: ${downloadUrl}`,
    "Sertifikan düzenlendiği anda geçerlidir, ayrıca onaylaman gerekmez.",
    "",
    `Sertifika Kodu: ${params.code}`,
    `Doğrulama Sayfası: ${params.verifyUrl}`,
    "",
    env.MAIL_FROM_NAME,
  ].join("\n");

  const subject = sanitizeHeaderValue(
    `Katılım Sertifikan: ${params.event.title}`
  );

  await mailer.sendMail({
    from: formatFromHeader(env.MAIL_FROM_NAME, env.GMAIL_USER),
    to: params.to,
    subject,
    text,
    html,
    attachments: [
      {
        filename: `${siteConfig.certificateFilePrefix}-${params.code}.pdf`,
        content: Buffer.from(params.pdf),
        contentType: "application/pdf",
      },
    ],
  });
}

/**
 * Sends a Turkish thank-you confirmation email when no certificate is issued.
 */
export async function sendThanksEmail(
  params: SendThanksEmailParams
): Promise<void> {
  const env = getEnv();
  const mailer = getTransport();

  const safeName = escapeHtml(params.fullName);
  const safeTitle = escapeHtml(params.event.title);
  const safeFromName = escapeHtml(env.MAIL_FROM_NAME);

  const html = buildEmailCardHtml({
    badge: safeFromName,
    heading: safeTitle,
    greeting: `Merhaba ${safeName},`,
    bodyParagraphs: [
      `<strong>${safeTitle}</strong> etkinliğine katılımın ve geri bildirimlerin için teşekkür ederiz.`,
      "Katılım kaydın başarıyla alındı. Gelecek etkinliklerimizde yeniden görüşmek dileğiyle!",
    ],
    footerNote: `${safeFromName} tarafından otomatik olarak gönderilmiştir.`,
  });

  const text = [
    `Merhaba ${params.fullName},`,
    "",
    `"${params.event.title}" etkinliğine katılımın ve geri bildirimlerin için teşekkür ederiz.`,
    "Katılım kaydın başarıyla alındı. Gelecek etkinliklerimizde yeniden görüşmek dileğiyle!",
    "",
    env.MAIL_FROM_NAME,
  ].join("\n");

  const subject = sanitizeHeaderValue(
    `Katılımın İçin Teşekkürler: ${params.event.title}`
  );

  await mailer.sendMail({
    from: formatFromHeader(env.MAIL_FROM_NAME, env.GMAIL_USER),
    to: params.to,
    subject,
    text,
    html,
  });
}
