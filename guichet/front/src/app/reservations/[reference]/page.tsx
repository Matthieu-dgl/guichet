import { ArrowLeft, PartyPopper } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Reveal } from "@/components/motion/reveal";
import { CancelButton } from "@/components/reservation/cancel-button";
import { LookupForm } from "@/components/reservation/lookup-form";
import { Ticket } from "@/components/reservation/ticket";
import { TicketSkeleton } from "@/components/ui/skeletons";
import { findSavedReservation } from "@/lib/reservation-cookie";
import { getReservation, hasStarted, normalizeReference } from "@/lib/reservations";

export const metadata: Metadata = {
  title: "Ma réservation",
  robots: { index: false },
};

export default function ReservationPage({ params, searchParams }: PageProps<"/reservations/[reference]">) {
  return (
    <div className="mx-auto max-w-3xl px-6 pb-28 pt-32">
      <Link
        href="/reservations"
        className="glass mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/75 transition-colors hover:text-white"
      >
        <ArrowLeft className="size-4" /> Mes réservations
      </Link>
      <Suspense fallback={<TicketSkeleton />}>
        <ReservationDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ReservationDetail({
  params,
  searchParams,
}: Pick<PageProps<"/reservations/[reference]">, "params" | "searchParams">) {
  const [{ reference: raw }, query] = await Promise.all([params, searchParams]);
  const reference = normalizeReference(raw);
  const saved = await findSavedReservation(reference);

  // Sans l'e-mail (autre navigateur, cookie effacé), on le demande avant de montrer quoi que ce soit
  const result = saved ? await getReservation(saved.reference, saved.email) : null;
  if (result && !result.ok && result.problem.status >= 500) {
    throw new Error(result.problem.detail);
  }
  if (!result?.ok) {
    return (
      <LookupForm
        reference={reference}
        intro="Pour afficher cette réservation, indiquez l'adresse e-mail utilisée pour la faire."
      />
    );
  }

  const reservation = result.data;
  const past = hasStarted(reservation.startsAt);
  const justBooked = query.confirmee === "1" && reservation.status === "CONFIRMED";

  return (
    <div className="space-y-6">
      {justBooked && (
        <Reveal y={16}>
          <div className="flex items-center gap-4 rounded-[24px] bg-emerald-400/12 p-5 ring-1 ring-emerald-300/30">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-400/20 text-emerald-200">
              <PartyPopper className="size-5" />
            </span>
            <div>
              <p className="font-semibold text-emerald-50">C&apos;est réservé !</p>
              <p className="text-sm text-emerald-100/75">
                Notez votre référence : avec votre e-mail, elle permet de retrouver vos places depuis n&apos;importe quel
                appareil.
              </p>
            </div>
          </div>
        </Reveal>
      )}
      <Reveal delay={0.05}>
        <Ticket
          reservation={reservation}
          past={past}
          actions={reservation.cancellable ? <CancelButton reference={reservation.reference} /> : undefined}
        />
      </Reveal>
    </div>
  );
}
