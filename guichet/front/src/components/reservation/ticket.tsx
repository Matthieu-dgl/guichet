import { CalendarDays, MapPin, Ticket as TicketIcon, User } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { capitalizeFirst, formatLongDate, formatPrice, formatTime } from "@/lib/format";
import type { Reservation } from "@/lib/types";

export function StatusBadge({ reservation, past }: { reservation: Reservation; past: boolean }) {
  const [label, style] =
    reservation.status === "CANCELLED"
      ? [reservation.refunded ? "Annulée · remboursée" : "Annulée", "bg-rose-500/15 text-rose-200 ring-rose-400/30"]
      : reservation.status === "EXPIRED"
        ? ["Expirée", "bg-white/8 text-white/60 ring-white/15"]
        : past
          ? ["Passée", "bg-white/8 text-white/60 ring-white/15"]
          : reservation.status === "PENDING_PAYMENT"
            ? ["En attente de paiement", "bg-amber-400/15 text-amber-100 ring-amber-300/30"]
            : ["Confirmée", "bg-emerald-400/15 text-emerald-200 ring-emerald-300/30"];
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${style}`}>{label}</span>;
}

/** Une réservation présentée comme un billet : la séance en haut, le détail et la référence en bas. */
export function Ticket({ reservation, past, actions }: { reservation: Reservation; past: boolean; actions?: ReactNode }) {
  const cancelled = reservation.status === "CANCELLED" || reservation.status === "EXPIRED";
  return (
    <article className={`glass-strong relative overflow-hidden rounded-[32px] ${cancelled ? "opacity-80" : ""}`}>
      <div className="pointer-events-none absolute -right-24 -top-24 size-64 rounded-full bg-fuchsia-500/20 blur-3xl" aria-hidden />

      <div className="relative p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/55">
            <TicketIcon className="size-3.5" /> Réservation
          </p>
          <StatusBadge reservation={reservation} past={past} />
        </div>
        <h2 className="mt-4 font-display text-4xl leading-none tracking-tight sm:text-5xl">
          <Link href={`/evenements/${reservation.eventSlug}`} className="hover:text-violet-200">
            {reservation.eventTitle}
          </Link>
        </h2>
        <ul className="mt-6 space-y-2.5 text-white/80">
          <Fact icon={<CalendarDays className="size-4" />}>
            {capitalizeFirst(formatLongDate(reservation.startsAt))} à {formatTime(reservation.startsAt)}
          </Fact>
          <Fact icon={<MapPin className="size-4" />}>
            {reservation.venueName}
            <span className="block text-sm text-white/50">{reservation.venueAddress}</span>
          </Fact>
          <Fact icon={<User className="size-4" />}>
            {reservation.customer.firstName} {reservation.customer.lastName}
            <span className="block text-sm text-white/50">{reservation.customer.email}</span>
          </Fact>
        </ul>
      </div>

      {/* Perforation du billet */}
      <div className="relative h-0">
        <span className="absolute -left-4 -top-4 size-8 rounded-full bg-night-950" aria-hidden />
        <span className="absolute -right-4 -top-4 size-8 rounded-full bg-night-950" aria-hidden />
        <div className="mx-6 border-t-2 border-dashed border-white/15" />
      </div>

      <div className="relative p-6 sm:p-8">
        <ul className="space-y-2">
          {reservation.lines.map((line) => (
            <li key={line.label} className="flex items-baseline justify-between gap-4 text-sm">
              <span className="text-white/75">
                {line.quantity} × {line.label}{" "}
                <span className="text-white/40">({formatPrice(line.unitPriceCents, reservation.currency)})</span>
              </span>
              <span className="tabular-nums">{formatPrice(line.subtotalCents, reservation.currency)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex items-baseline justify-between border-t border-white/10 pt-4">
          <span className="text-white/60">
            Total · {reservation.seats} place{reservation.seats > 1 ? "s" : ""}
          </span>
          <span className="text-2xl font-semibold tabular-nums">{formatPrice(reservation.totalCents, reservation.currency)}</span>
        </div>

        <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-white/45">Référence</p>
            <p className="mt-1 font-mono text-3xl font-semibold tracking-[0.12em] text-gradient">{reservation.reference}</p>
          </div>
          {actions}
        </div>
        {reservation.status === "CANCELLED" && reservation.cancelledAt && (
          <p className="mt-4 text-sm text-white/50">
            Annulée le {formatLongDate(reservation.cancelledAt)}.
            {reservation.refunded &&
              ` ${formatPrice(reservation.totalCents, reservation.currency)} remboursés sur le moyen de paiement utilisé.`}
          </p>
        )}
        {reservation.status === "EXPIRED" && (
          <p className="mt-4 text-sm text-white/50">Non payée à temps : les places ont été libérées, rien n&apos;a été débité.</p>
        )}
        {reservation.paidAt && reservation.status === "CONFIRMED" && (
          <p className="mt-4 text-sm text-white/50">Payée le {formatLongDate(reservation.paidAt)}.</p>
        )}
      </div>
    </article>
  );
}

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 text-violet-300">{icon}</span>
      <span>{children}</span>
    </li>
  );
}
