import Link from "next/link";
import { siteConfig } from "@/site.config";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[#0B1F4B]/10 bg-[#FBFAF7] py-6 px-4 text-center text-xs text-[#0B1F4B]/65">
      <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <span>
          Powered by{" "}
          <a
            href={siteConfig.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#0B1F4B] underline decoration-[#E8692E]/60 underline-offset-2 transition-colors hover:text-[#E8692E]"
          >
            {siteConfig.poweredBy}
          </a>
        </span>
        <span aria-hidden="true" className="text-[#0B1F4B]/30">
          ·
        </span>
        <Link
          href="/kvkk"
          className="font-medium text-[#0B1F4B]/80 underline-offset-2 transition-colors hover:text-[#E8692E] hover:underline"
        >
          KVKK
        </Link>
      </div>
    </footer>
  );
}
