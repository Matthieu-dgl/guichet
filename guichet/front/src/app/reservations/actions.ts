"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { findSavedReservation, rememberReservation } from "@/lib/reservation-cookie";
import {
  cancelReservation,
  createReservation,
  getReservation,
  isUuid,
  MAX_SEATS,
  normalizeReference,
  type ApiProblem,
} from "@/lib/reservations";

/*
 * Tout ce qui arrive ici vient du navigateur : rien n'est cru sur parole. Le service réservation
 * relit les tarifs et la capacité dans le catalogue, et chaque réservation n'est accessible
 * qu'avec sa référence ET l'e-mail du client.
 */

type CustomerField = "firstName" | "lastName" | "email";

export type BookingState = {
  message?: string;
  fieldErrors?: Partial<Record<CustomerField | "items", string>>;
};

export type FormState = { message?: string };

function text(formData: FormData, name: string, max: number) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** "customer.email" -> "email", "items[0].quantity" -> "items" */
function toBookingState(problem: ApiProblem): BookingState {
  const fieldErrors: BookingState["fieldErrors"] = {};
  for (const [field, message] of Object.entries(problem.errors ?? {})) {
    const key = field.startsWith("customer.") ? field.slice("customer.".length) : field.split(/[.[]/)[0];
    if (key === "firstName" || key === "lastName" || key === "email" || key === "items") {
      fieldErrors[key] ??= message.charAt(0).toUpperCase() + message.slice(1) + ".";
    }
  }
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return {
    message: hasFieldErrors ? "Vérifiez les champs signalés." : problem.detail,
    fieldErrors: hasFieldErrors ? fieldErrors : undefined,
  };
}

export async function bookSeats(performanceId: string, _previous: BookingState, formData: FormData): Promise<BookingState> {
  if (!isUuid(performanceId)) {
    return { message: "Séance inconnue." };
  }

  const tiers = formData.getAll("tier").map(String);
  const quantities = formData.getAll("quantity").map((value) => Number.parseInt(String(value), 10));
  const items = tiers
    .map((tier, index) => ({ tier: tier.slice(0, 60), quantity: quantities[index] }))
    .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);
  const customer = {
    firstName: text(formData, "firstName", 80),
    lastName: text(formData, "lastName", 80),
    email: text(formData, "email", 254),
  };

  const seats = items.reduce((sum, item) => sum + item.quantity, 0);
  if (seats === 0) {
    return { fieldErrors: { items: "Choisissez au moins une place." } };
  }
  if (seats > MAX_SEATS) {
    return { fieldErrors: { items: `${MAX_SEATS} places au plus par réservation.` } };
  }

  const result = await createReservation({ performanceId, customer, items });
  if (!result.ok) {
    return toBookingState(result.problem);
  }

  await rememberReservation({ reference: result.data.reference, email: result.data.customer.email });
  // Payante : direction le paiement (places bloquées en attendant). Gratuite : déjà confirmée.
  redirect(
    result.data.status === "PENDING_PAYMENT"
      ? `/reservations/${result.data.reference}/paiement`
      : `/reservations/${result.data.reference}?confirmee=1`,
  );
}

/** Retrouve une réservation faite ailleurs (autre navigateur, cookie effacé...). */
export async function findReservation(_previous: FormState, formData: FormData): Promise<FormState> {
  const reference = normalizeReference(text(formData, "reference", 20));
  const email = text(formData, "email", 254);
  if (!reference || !email) {
    return { message: "Indiquez la référence et l'adresse e-mail de la réservation." };
  }

  const result = await getReservation(reference, email);
  if (!result.ok) {
    return {
      message:
        result.problem.status === 404
          ? "Aucune réservation ne correspond à cette référence et cette adresse e-mail."
          : result.problem.detail,
    };
  }

  await rememberReservation({ reference: result.data.reference, email: result.data.customer.email });
  redirect(`/reservations/${result.data.reference}`);
}

export async function cancelBooking(reference: string): Promise<FormState> {
  // L'e-mail vient du cookie httpOnly, pas du formulaire : seul ce navigateur peut annuler sans ressaisie
  const saved = await findSavedReservation(reference);
  if (!saved) {
    return { message: "Retrouvez d'abord cette réservation avec votre adresse e-mail." };
  }

  const result = await cancelReservation(saved.reference, saved.email);
  if (!result.ok) {
    return { message: result.problem.detail };
  }
  refresh();
  return {};
}
