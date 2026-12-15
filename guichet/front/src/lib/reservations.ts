import { connection } from "next/server";

import type { PaymentSession, Reservation, ReservationRequest } from "./types";

/**
 * Client du service réservation. Appelé uniquement côté serveur (Server Components et Server
 * Actions) : l'API n'est jamais exposée au navigateur.
 */
function baseUrl() {
  return process.env.RESERVATION_API_URL ?? "http://localhost:8081";
}

export { MAX_SEATS } from "./booking-rules";

/** Erreur renvoyée par le service, au format Problem Details. */
export type ApiProblem = {
  status: number;
  detail: string;
  errors?: Record<string, string>;
};

export type ApiResult<T> = { ok: true; data: T } | { ok: false; problem: ApiProblem };

const UNAVAILABLE: ApiProblem = {
  status: 503,
  detail: "Le service de réservation ne répond pas. Réessayez dans quelques instants.",
};

async function call<T>(path: string, init?: { method: "POST"; body: unknown }): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(init ? { "Content-Type": "application/json" } : {}),
      },
      body: init ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    return { ok: false, problem: UNAVAILABLE };
  }
  if (response.ok) {
    return { ok: true, data: (await response.json()) as T };
  }
  const body = (await response.json().catch(() => null)) as Partial<ApiProblem> | null;
  return {
    ok: false,
    problem: {
      status: response.status,
      detail: body?.detail ?? (response.status >= 500 ? UNAVAILABLE.detail : `Erreur ${response.status}`),
      errors: body?.errors,
    },
  };
}

/**
 * Places déjà réservées par séance. null si le service ne répond pas : la page reste
 * consultable, seule l'indication de places restantes disparaît.
 */
export async function getReservedSeats(performanceIds: string[]): Promise<Map<string, number> | null> {
  await connection();
  if (performanceIds.length === 0) {
    return new Map();
  }
  const params = new URLSearchParams({ performanceIds: performanceIds.slice(0, 50).join(",") });
  const result = await call<{ performanceId: string; reservedSeats: number }[]>(`/api/v1/availability?${params}`);
  if (!result.ok) {
    return null;
  }
  return new Map(result.data.map((a) => [a.performanceId, a.reservedSeats]));
}

export function createReservation(request: ReservationRequest) {
  return call<Reservation>("/api/v1/reservations", { method: "POST", body: request });
}

export async function getReservation(reference: string, email: string) {
  await connection();
  const params = new URLSearchParams({ email });
  return call<Reservation>(`/api/v1/reservations/${encodeURIComponent(reference)}?${params}`);
}

/** Formulaire de paiement ; met d'abord la réservation à jour si le paiement a abouti ou expiré. */
export async function getPaymentSession(reference: string, email: string) {
  await connection();
  const params = new URLSearchParams({ email });
  return call<PaymentSession>(`/api/v1/reservations/${encodeURIComponent(reference)}/payment?${params}`);
}

/** Au retour du formulaire Stripe : le service vérifie le paiement et confirme la réservation. */
export function confirmReservationPayment(reference: string, email: string) {
  return call<Reservation>(`/api/v1/reservations/${encodeURIComponent(reference)}/payment-confirmation`, {
    method: "POST",
    body: { email },
  });
}

export function cancelReservation(reference: string, email: string) {
  return call<Reservation>(`/api/v1/reservations/${encodeURIComponent(reference)}/cancellation`, {
    method: "POST",
    body: { email },
  });
}

/** "k7qm 3xpa" -> "K7QM-3XPA", comme le service. */
export function normalizeReference(reference: string) {
  const compact = reference.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return compact.length === 8 ? `${compact.slice(0, 4)}-${compact.slice(4)}` : compact;
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Clé publishable Stripe, lue à l'exécution (la même image sert en test et en production). */
export function stripePublishableKey() {
  const key = process.env.STRIPE_PUBLISHABLE_KEY?.trim();
  return key?.startsWith("pk_") ? key : null;
}

/** La séance a-t-elle commencé ? Lu à chaque requête, après les données (rendu dynamique). */
export function hasStarted(startsAt: string) {
  return new Date(startsAt).getTime() <= Date.now();
}
