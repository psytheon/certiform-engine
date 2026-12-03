import type { EventConfig } from "@/core/config/schema";
import { siteConfig } from "@/site.config";

interface EventHeaderProps {
  event: Pick<EventConfig, "title" | "subtitle" | "series" | "speaker" | "location">;
}

export function EventHeader({ event }: EventHeaderProps) {
  const seriesBadge = event.series
    ? `${event.series.name.toLocaleUpperCase("tr-TR")} · ETKİNLİK ${event.series.index}`
    : null;

  return (
    <header className="mb-6 space-y-3 text-center">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="inline-flex items-center rounded-full bg-[#0B1F4B] px-3 py-1 text-xs font-bold tracking-wider text-[#FBFAF7]">
          {siteConfig.shortName}
        </span>
        {seriesBadge ? (
          <span className="inline-flex items-center rounded-full bg-[#E8692E] px-3 py-1 text-xs font-semibold tracking-wide text-white">
            {seriesBadge}
          </span>
        ) : null}
      </div>

      <h1 className="font-serif text-2xl font-bold leading-snug tracking-tight text-[#0B1F4B] sm:text-3xl">
        {event.title}
      </h1>

      {event.subtitle ? (
        <p className="text-sm text-[#0B1F4B]/75">{event.subtitle}</p>
      ) : null}

      {event.speaker || event.location ? (
        <p className="text-xs font-medium text-[#0B1F4B]/65">
          {[event.speaker, event.location].filter(Boolean).join(" · ")}
        </p>
      ) : null}
    </header>
  );
}
