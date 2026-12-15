import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Reveal } from "@/components/motion/reveal";
import { PaymentForm } from "@/components/reservation/payment-form";
import { BookingSkeleton } from "@/components/ui/skeletons";
import { capitalizeFirst, formatLongDate, formatPrice, formatTime } from "@/lib/format";
import { findSavedReservation } from "@/lib/reservation-cookie";
import { getPaymentSession, getReservation, normalizeReference, stripePublishableKey } from "@/lib/reservations";

export const metadata: Metadata = {
  title: "Paiement",
  robots: { index: false },
};

export default function PaymentPage({ params, searchParams }: PageProps<"/reservations/[reference]/paiement">) {
  return (
    <div className="mx-auto max-w-6xl px-6 pb-28 pt-32">
      <Suspense fallback={<BookingSkeleton />}>
        <PaymentStep params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PaymentStep({
  params,
  searchParams,
}: Pick<PageProps<"/reservations/[reference]/paiement">, "params" | "searchParams">) {
  const [{ reference: raw }, query] = await Promise.all([params, searchParams]);
  const reference = normalizeReference(raw);
  const saved = await findSavedReservation(reference);
  if (!saved) {
    // Sans l'e-mail (autre navigateur), la page de la réservation le demande d'abord
    redirect(`/reservations/${reference}`);
  }

  // Met aussi la réservation à jour si elle a été payée ou si le délai est passé
  const session = await getPaymentSession(saved.reference, saved.email);
  if (!session.ok) {
    if (session.problem.status >= 500) {
      throw new Error(session.problem.detail);
    }
    redirect(`/reservations/${reference}`);
  }
  if (!session.data.clientSecret) {
    redirect(`/reservations/${reference}${session.data.status === "CONFIRMED" ? "?confirmee=1" : ""}`);
  }

  const result = await getReservation(saved.reference, saved.email);
  if (!result.ok) {
    throw new Error(result.problem.detail);
  }
  const reservation = result.data;
  const publishableKey = stripePublishableKey();
  const amountLabel = formatPrice(session.data.amountCents, session.data.currency);

  return (
    <>
      <Link
        href={`/reservations/${reference}`}
        className="glass mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/75 transition-colors hover:text-white"
      >
        <ArrowLeft className="size-4" /> Ma réservation
      </Link>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
        <Reveal y={30} className="self-start lg:sticky lg:top-28">
          <aside className="glass rounded-[32px] p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/55">Récapitulatif</p>
            <h2 className="mt-3 font-display text-4xl leading-none tracking-tight">{reservation.eventTitle}</h2>
            <p className="mt-4 flex gap-3 text-white/85">
              <CalendarDays className="mt-0.5 size-4 shrink-0 text-violet-300" />
              <span>
                {capitalizeFirst(formatLongDate(reservation.startsAt))} à {formatTime(reservation.startsAt)}
              </span>
            </p>
            <p className="mt-2 flex gap-3 text-white/85">
              <MapPin className="mt-0.5 size-4 shrink-0 text-violet-300" />
              <span>
                {reservation.venueName}
                <span className="block text-sm text-white/50">{reservation.venueAddress}</span>
              </span>
            </p>
            <ul className="mt-5 space-y-2 border-t border-dashed border-white/15 pt-4 text-sm">
              {reservation.lines.map((line) => (
                <li key={line.label} className="flex justify-between gap-4">
                  <span className="text-white/75">
                    {line.quantity} × {line.label}
                  </span>
                  <span className="tabular-nums">{formatPrice(line.subtotalCents, reservation.currency)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-baseline justify-between border-t border-white/10 pt-4">
              <span className="text-white/60">Total</span>
              <span className="text-2xl font-semibold tabular-nums">{amountLabel}</span>
            </div>
            <p className="mt-4 font-mono text-sm tracking-widest text-white/50">{reservation.reference}</p>
          </aside>
        </Reveal>

        <Reveal delay={0.1}>
          <h1 className="mb-6 font-display text-5xl leading-none tracking-tight sm:text-6xl">Payer</h1>
          {publishableKey ? (
            <PaymentForm
              publishableKey={publishableKey}
              clientSecret={session.data.clientSecret}
              reference={reservation.reference}
              amountLabel={amountLabel}
              expiresAt={session.data.expiresAt}
              failed={query.echec === "1"}
            />
          ) : (
            <p className="glass rounded-[28px] p-6 text-white/70">
              Le paiement en ligne n&apos;est pas configuré sur ce site (clé Stripe absente).
            </p>
          )}
          <p className="mt-4 text-xs text-white/40">
            Mode test : carte 4242 4242 4242 4242, date d&apos;expiration future, n&apos;importe quel code.
          </p>
        </Reveal>
      </div>
    </>
  );
}
