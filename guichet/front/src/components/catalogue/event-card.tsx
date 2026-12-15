"use client";

import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import Link from "next/link";

import { EventPoster } from "@/components/event-poster";
import { Tilt } from "@/components/motion/tilt";
import type { EventCardData } from "@/lib/view-models";

/** Carte en verre qui s'incline en 3D : l'affiche et le texte flottent à des profondeurs différentes. */
export function EventCard({ event }: { event: EventCardData }) {
  return (
    <Tilt className="h-full" innerClassName="rounded-[28px]" max={9}>
      <Link
        href={`/evenements/${event.slug}`}
        className="group relative block h-full rounded-[28px] outline-none focus-visible:ring-2 focus-visible:ring-violet-300/70"
        style={{ transformStyle: "preserve-3d" }}
      >
        <div aria-hidden className="glass absolute inset-0 rounded-[28px]" />
        <div className="relative flex h-full flex-col p-3" style={{ transformStyle: "preserve-3d" }}>
          <div style={{ transform: "translateZ(46px)" }}>
            <EventPoster
              slug={event.slug}
              title={event.title}
              subtitle={event.subtitle}
              category={event.category}
              featured={event.featured}
              className="aspect-[4/4.4] rounded-[22px] shadow-[0_24px_50px_-20px_rgba(0,0,0,0.8)]"
            />
          </div>

          <div className="flex flex-1 flex-col gap-2.5 px-2 pb-2 pt-4" style={{ transform: "translateZ(26px)" }}>
            {event.dateLabel && (
              <p className="flex items-center gap-2 text-sm font-medium text-white">
                <CalendarDays className="size-4 text-violet-300" />
                <span className="first-letter:uppercase">{event.dateLabel}</span>
                {event.otherDates > 0 && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/70">
                    +{event.otherDates} date{event.otherDates > 1 ? "s" : ""}
                  </span>
                )}
              </p>
            )}
            {event.venueLabel && (
              <p className="flex items-start gap-2 text-sm text-white/60">
                <MapPin className="mt-0.5 size-4 shrink-0 text-white/40" />
                <span className="line-clamp-1">
                  {event.venueLabel} · {event.city}
                </span>
              </p>
            )}
            <div className="mt-auto flex items-center justify-between pt-2">
              <span className="text-sm font-semibold text-white">{event.priceLabel ?? "Tarifs à venir"}</span>
              <span className="grid size-9 place-items-center rounded-full bg-white/10 text-white transition-all duration-300 group-hover:rotate-45 group-hover:bg-white group-hover:text-night-950">
                <ArrowUpRight className="size-4" />
              </span>
            </div>
          </div>
        </div>
      </Link>
    </Tilt>
  );
}
