/**
 * Site identity: the one place for the organisation's name and branding.
 * Everything here is specific to the deployment, not to the certiform engine.
 * Replace these sample values with your organisation's.
 */
export const siteConfig = {
  orgName: "Örnek Üniversitesi Örnek Topluluğu",
  shortName: "Örnek Topluluk",
  /** Browser tab title and default e-mail sender name. */
  siteTitle: "Örnek Topluluk Etkinlik",
  siteDescription: "Etkinlik katılım ve sertifika sistemi.",
  /** Certificate PDF file name prefix: <prefix>-<CODE>.pdf */
  certificateFilePrefix: "Katilim-Sertifikasi",
  instagram: "ornektopluluk",
  repoUrl: "https://github.com/psytheon/certiform-engine",
  poweredBy: "certiform",
} as const;

export type SiteConfig = typeof siteConfig;
