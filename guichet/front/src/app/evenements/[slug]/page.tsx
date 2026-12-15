import { ArrowLeft, CalendarDays, Clock, Euro, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PerformanceList, type PerformanceItem } from "@/components/event/performance-list";
import { EventPoster } from "@/components/event-poster";
import { Reveal } from "@/components/motion/reveal";
import { Tilt } from "@/components/motion/tilt";
import { EventDetailSkeleton } from "@/components/ui/skeletons";
import { getEvent } from "@/lib/catalogue";
import { CATEGORY_THEMES } from "@/lib/categories";
import { dateParts, formatDuration, formatPrice, formatTime } from "@/lib/format";
import { getReservedSeats } from "@/lib/reservations";
import type { EventDetails } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/evenements/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = await getEvent(slug);
  if (!event) {
    return { title: "Événement introuvable" };
  }
  return { title: event.title, description: event.subtitle ?? event.description.slice(0, 160) };
}

export default function EventPage({ params }: PageProps<"/evenements/[slug]">) {
  return (
    <div className="mx-auto max-w-7xl px-6 pb-28 pt-32">
      <Link
        href="/#programmation"
        className="glass mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/75 transition-colors hover:text-white"
      >
        <ArrowLeft className="size-4" /> Programmation
      </Link>
      <Suspense fallback={<EventDetailSkeleton />}>
        <EventDetail params={params} />
      </Suspense>
    </div>
  );
}

async function EventDetail({ params }: { params: PageProps<"/evenements/[slug]">["params"] }) {
  const { slug } = await params;
  const event = await getEvent(slug);
  if (!event) {
    notFound();
  }
  // Sans réponse du service réservation, la fiche s'affiche quand même, sans les places restantes
  const reserved = await getReservedSeats(event.performances.map((p) => p.id));

  const { Icon, label } = CATEGORY_THEMES[event.category];
  const facts = [
    event.performances.length > 0 && {
      icon: CalendarDays,
      text: `${event.performances.length} date${event.performances.length > 1 ? "s" : ""}`,
    },
    event.durationMinutes && { icon: Clock, text: formatDuration(event.durationMinutes) },
    event.minAge !== null && event.minAge > 0 && { icon: Users, text: `Dès ${event.minAge} ans` },
    event.minPriceCents !== null && { icon: Euro, text: `Dès ${formatPrice(event.minPriceCents, event.currency)}` },
  ].filter((fact) => fact !== false && fact !== null && fact !== 0) as { icon: typeof Clock; text: string }[];

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="self-start lg:sticky lg:top-28">
        <Reveal y={40}>
          <Tilt innerClassName="rounded-[32px]" max={7} scale={1.01}>
            <div className="glass-strong rounded-[32px] p-3" style={{ transformStyle: "preserve-3d" }}>
              <div style={{ transform: "translateZ(50px)" }}>
                <EventPoster
                  slug={event.slug}
                  title={event.title}
                  subtitle={event.subtitle}
                  category={event.category}
                  featured={event.featured}
                  variant="hero"
                  className="aspect-[4/5] rounded-[26px] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)]"
                />
              </div>
            </div>
          </Tilt>
        </Reveal>
      </div>

      <div className="space-y-10">
        <Reveal delay={0.1}>
          <article className="glass rounded-[32px] p-7 sm:p-9">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/8 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-white/75 ring-1 ring-white/12">
              <Icon className="size-3.5" /> {label}
            </p>
            {event.status === "CANCELLED" && (
              <p className="mt-4 rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-100 ring-1 ring-rose-400/30">
                Cet événement est annulé.
              </p>
            )}
            <h1 className="mt-5 font-display text-5xl leading-[0.95] tracking-tight sm:text-7xl">{event.title}</h1>
            {event.subtitle && <p className="mt-3 text-lg text-white/65">{event.subtitle}</p>}
            {facts.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-2">
                {facts.map(({ icon: FactIcon, text }) => (
                  <li key={text} className="flex items-center gap-2 rounded-full bg-white/6 px-3.5 py-2 text-sm ring-1 ring-white/10">
                    <FactIcon className="size-4 text-violet-300" /> {text}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-7 text-[17px] leading-relaxed text-white/75">{event.description}</p>
          </article>
        </Reveal>

        <section>
          <Reveal delay={0.15}>
            <h2 className="mb-5 font-display text-4xl tracking-tight">Dates &amp; tarifs</h2>
          </Reveal>
          <PerformanceList items={toPerformanceItems(event, reserved)} />
        </section>
      </div>
    </div>
  );
}

function toPerformanceItems(event: EventDetails, reserved: Map<string, number> | null): PerformanceItem[] {
  return event.performances.map((performance) => {
    const { day, month, weekday } = dateParts(performance.startsAt);
    const remaining = reserved
      ? Math.max(0, performance.venue.capacity - (reserved.get(performance.id) ?? 0))
      : null;
    const soldOut = performance.status === "SOLD_OUT" || remaining === 0;
    return {
      id: performance.id,
      day,
      month,
      weekday,
      time: formatTime(performance.startsAt),
      venueName: performance.venue.name,
      city: performance.venue.city,
      address: `${performance.venue.address}, ${performance.venue.postalCode} ${performance.venue.city}`,
      status: soldOut && performance.status !== "CANCELLED" ? "SOLD_OUT" : performance.status,
      bookable: event.status === "PUBLISHED" && performance.status === "SCHEDULED" && !soldOut,
      // Affiché quand il reste peu de places (moins de 10 % de la salle, ou moins de 50)
      remaining: remaining !== null && remaining > 0 && (remaining < 50 || remaining < performance.venue.capacity / 10)
        ? remaining
        : null,
      priceFrom:
        performance.minPriceCents === null ? null : formatPrice(performance.minPriceCents, event.currency),
      tiers: performance.priceTiers.map((tier) => ({
        label: tier.label,
        price: formatPrice(tier.priceCents, event.currency),
      })),
    };
  });
}
