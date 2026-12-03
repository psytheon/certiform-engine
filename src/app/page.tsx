import { siteConfig } from "@/site.config";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-16 text-center">
      <div className="w-full rounded-2xl border border-[#0B1F4B]/10 bg-white p-8 shadow-sm sm:p-10">
        <span className="inline-flex items-center rounded-full bg-[#E8692E]/10 px-3 py-1 text-xs font-semibold tracking-wider text-[#E8692E] uppercase">
          {siteConfig.shortName}
        </span>
        <h1 className="mt-4 font-serif text-3xl font-bold tracking-tight text-[#0B1F4B] sm:text-4xl">
          {siteConfig.poweredBy}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#0B1F4B]/75">
          Etkinlik katılım formları ve doğrulanabilir dijital katılım sertifikaları için
          hafif ve güvenli etkinlik sistemi.
        </p>
        <div className="mt-6 border-t border-[#0B1F4B]/10 pt-5 text-xs text-[#0B1F4B]/60">
          Powered by{" "}
          <a
            href={siteConfig.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#0B1F4B] underline decoration-[#E8692E]/60 underline-offset-2 hover:text-[#E8692E]"
          >
            {siteConfig.poweredBy}
          </a>
        </div>
      </div>
    </main>
  );
}
