import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Reveal } from "@/components/motion/reveal";
import { LookupForm } from "@/components/reservation/lookup-form";
import { StatusBadge } from "@/components/reservation/ticket";
import { capitalizeFirst, formatPrice, formatShortDate, formatTime } from "@/lib/format";
import { savedReservations } from "@/lib/reservation-cookie";
import { getReservation, hasStarted } from "@/lib/reservations";
import type { Reservation } from "@/lib/types";

export const metadata: Metadata = {
  title: "Mes réservations",
  robots: { index: false },
};

export default function ReservationsPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 pb-28 pt-32">
      <Reveal>
        <h1 className="font-display text-5xl tracking-tight sm:text-6xl">Mes réservations</h1>
        <p className="mt-3 text-white/60">Les réservations faites ou retrouvées depuis ce navigateur.</p>
      </Reveal>
      <div className="mt-10 space-y-10">
        <Suspense fallback={<ListSkeleton />}>
          <ReservationList />
        </Suspense>
        <Reveal delay={0.1}>
          <LookupForm />
        </Reveal>
      </div>
    </div>
  );
}

async function ReservationList() {
  const saved = await savedReservations();
  const results = await Promise.all(saved.map((entry) => getReservation(entry.reference, entry.email)));
  const unavailable = results.some((result) => !result.ok && result.problem.status >= 500);
  const reservations = results
    .flatMap((result) => (result.ok ? [result.data] : []))
    .map((reservation) => ({ reservation, past: hasStarted(reservation.startsAt) }));

  // À venir d'abord (la plus proche en tête), puis les passées et annulées (la plus récente en tête)
  const isActive = (r: (typeof reservations)[number]) =>
    !r.past && (r.reservation.status === "CONFIRMED" || r.reservation.status === "PENDING_PAYMENT");
  const active = reservations.filter(isActive);
  const others = reservations.filter((r) => !isActive(r));
  active.sort((a, b) => a.reservation.startsAt.localeCompare(b.reservation.startsAt));
  others.sort((a, b) => b.reservation.startsAt.localeCompare(a.reservation.startsAt));

  return (
    <div className="space-y-3">
      {unavailable && (
        <p className="rounded-2xl bg-amber-400/12 px-4 py-3 text-sm text-amber-100 ring-1 ring-amber-300/30">
          Le service de réservation ne répond pas : certaines réservations ne peuvent pas être affichées.
        </p>
      )}
      {reservations.length === 0 && !unavailable ? (
        <div className="glass rounded-[28px] p-6 text-white/65">
          <p>Aucune réservation pour le moment.</p>
          <Link href="/#programmation" className="mt-4 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950">
            Voir la programmation
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {[...active, ...others].map(({ reservation, past }, index) => (
            <li key={reservation.reference}>
              <Reveal delay={index * 0.05} y={16}>
                <ReservationRow reservation={reservation} past={past} />
              </Reveal>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReservationRow({ reservation, past }: { reservation: Reservation; past: boolean }) {
  const muted = past || reservation.status === "CANCELLED" || reservation.status === "EXPIRED";
  return (
    <Link
      href={`/reservations/${reservation.reference}`}
      className={`glass group flex items-center gap-4 rounded-[26px] p-4 pr-5 transition-colors hover:bg-white/6 sm:gap-5 ${muted ? "opacity-70" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-display text-2xl leading-tight">{reservation.eventTitle}</p>
          <StatusBadge reservation={reservation} past={past} />
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/55">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> {capitalizeFirst(formatShortDate(reservation.startsAt))} · {formatTime(reservation.startsAt)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-3.5" /> {reservation.venueName}
          </span>
        </p>
      </div>
      <div className="hidden text-right sm:block">
        <p className="font-mono text-sm tracking-widest text-white/70">{reservation.reference}</p>
        <p className="text-sm text-white/50">
          {reservation.seats} place{reservation.seats > 1 ? "s" : ""} · {formatPrice(reservation.totalCents, reservation.currency)}
        </p>
      </div>
      <ArrowUpRight className="size-5 shrink-0 text-white/40 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" />
    </Link>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: 2 }, (_, i) => (
        <div key={i} className="glass skeleton h-22 rounded-[26px]" />
      ))}
    </div>
  );
}
