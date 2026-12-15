import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EventPoster } from "@/components/event-poster";
import { Reveal } from "@/components/motion/reveal";
import { BookingForm } from "@/components/reservation/booking-form";
import { BookingSkeleton } from "@/components/ui/skeletons";
import { getPerformance } from "@/lib/catalogue";
import { capitalizeFirst, formatLongDate, formatTime } from "@/lib/format";
import { getReservedSeats, hasStarted, isUuid, MAX_SEATS } from "@/lib/reservations";
import type { PerformanceDetails } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/reserver/[performanceId]">): Promise<Metadata> {
  const { performanceId } = await params;
  const performance = isUuid(performanceId) ? await getPerformance(performanceId) : null;
  return { title: performance ? `Réserver — ${performance.event.title}` : "Séance introuvable" };
}

export default function BookingPage({ params }: PageProps<"/reserver/[performanceId]">) {
  return (
    <div className="mx-auto max-w-6xl px-6 pb-28 pt-32">
      <Suspense fallback={<BookingSkeleton />}>
        <Booking params={params} />
      </Suspense>
    </div>
  );
}

async function Booking({ params }: { params: PageProps<"/reserver/[performanceId]">["params"] }) {
  const { performanceId } = await params;
  if (!isUuid(performanceId)) {
    notFound();
  }
  const [performance, reserved] = await Promise.all([
    getPerformance(performanceId),
    getReservedSeats([performanceId]),
  ]);
  if (!performance || performance.event.status === "DRAFT") {
    notFound();
  }

  const remaining = reserved ? Math.max(0, performance.venue.capacity - (reserved.get(performanceId) ?? 0)) : null;
  const closedReason = whyClosed(performance, remaining);

  return (
    <>
      <Link
        href={`/evenements/${performance.event.slug}`}
        className="glass mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/75 transition-colors hover:text-white"
      >
        <ArrowLeft className="size-4" /> {performance.event.title}
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
        <Reveal y={30} className="self-start lg:sticky lg:top-28">
          <aside className="glass rounded-[32px] p-3">
            <EventPoster
              slug={performance.event.slug}
              title={performance.event.title}
              subtitle={performance.event.subtitle}
              category={performance.event.category}
              className="aspect-[4/3] rounded-[26px]"
            />
            <div className="space-y-3 px-3 pb-3 pt-5">
              <p className="flex gap-3 text-white/85">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-violet-300" />
                <span>
                  {capitalizeFirst(formatLongDate(performance.startsAt))} à {formatTime(performance.startsAt)}
                </span>
              </p>
              <p className="flex gap-3 text-white/85">
                <MapPin className="mt-0.5 size-4 shrink-0 text-violet-300" />
                <span>
                  {performance.venue.name}
                  <span className="block text-sm text-white/50">
                    {performance.venue.address}, {performance.venue.postalCode} {performance.venue.city}
                  </span>
                </span>
              </p>
            </div>
          </aside>
        </Reveal>

        <Reveal delay={0.1}>
          <h1 className="mb-6 font-display text-5xl leading-none tracking-tight sm:text-6xl">Réserver</h1>
          {closedReason ? (
            <div className="glass rounded-[28px] p-6">
              <p className="text-lg">{closedReason}</p>
              <Link
                href={`/evenements/${performance.event.slug}`}
                className="mt-5 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950"
              >
                Voir les autres dates
              </Link>
            </div>
          ) : (
            <BookingForm
              performanceId={performance.id}
              tiers={performance.priceTiers}
              currency={performance.currency}
              remaining={remaining}
              maxSeats={MAX_SEATS}
            />
          )}
        </Reveal>
      </div>
    </>
  );
}

/** Raison pour laquelle la séance ne se réserve pas, ou null si elle est ouverte. */
function whyClosed(performance: PerformanceDetails, remaining: number | null) {
  if (performance.event.status === "CANCELLED" || performance.status === "CANCELLED") {
    return "Cette séance est annulée.";
  }
  if (hasStarted(performance.startsAt)) {
    return "Cette séance est passée.";
  }
  if (performance.status === "SOLD_OUT" || remaining === 0) {
    return "Cette séance est complète.";
  }
  if (performance.priceTiers.length === 0) {
    return "Les tarifs de cette séance ne sont pas encore publiés.";
  }
  return null;
}
