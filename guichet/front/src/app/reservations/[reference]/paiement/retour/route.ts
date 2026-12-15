import { redirect } from "next/navigation";

import { findSavedReservation } from "@/lib/reservation-cookie";
import { confirmReservationPayment, normalizeReference } from "@/lib/reservations";

/**
 * Retour de Stripe après le paiement (return_url). Le résultat transmis dans l'URL n'est pas cru :
 * le service réservation interroge le service paiement, et ne confirme que si le paiement a abouti.
 */
export async function GET(_request: Request, context: RouteContext<"/reservations/[reference]/paiement/retour">) {
  const reference = normalizeReference((await context.params).reference);
  const saved = await findSavedReservation(reference);
  if (!saved) {
    redirect(`/reservations/${reference}`);
  }

  const result = await confirmReservationPayment(saved.reference, saved.email);
  if (!result.ok) {
    redirect(`/reservations/${reference}`);
  }
  switch (result.data.status) {
    case "CONFIRMED":
      redirect(`/reservations/${reference}?confirmee=1`);
    case "PENDING_PAYMENT":
      // Refusé, abandonné, ou encore en traitement : retour au formulaire
      redirect(`/reservations/${reference}/paiement?echec=1`);
    default:
      redirect(`/reservations/${reference}`);
  }
}
