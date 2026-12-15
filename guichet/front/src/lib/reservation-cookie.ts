import { cookies } from "next/headers";

import { normalizeReference } from "./reservations";

/**
 * Les réservations faites ou retrouvées depuis ce navigateur (référence + e-mail), dans un cookie
 * httpOnly : sans compte client, c'est ce qui permet d'afficher "Mes réservations" et d'annuler
 * sans ressaisir son e-mail. Pas de drapeau Secure : le front est servi en HTTP dans le cluster.
 */
const COOKIE = "guichet_reservations";
const MAX_ENTRIES = 20;

export type SavedReservation = { reference: string; email: string };

function isSaved(value: unknown): value is SavedReservation {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SavedReservation).reference === "string" &&
    typeof (value as SavedReservation).email === "string"
  );
}

export async function savedReservations(): Promise<SavedReservation[]> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    return Array.isArray(parsed) ? parsed.filter(isSaved).slice(0, MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

export async function findSavedReservation(reference: string) {
  const wanted = normalizeReference(reference);
  return (await savedReservations()).find((saved) => saved.reference === wanted) ?? null;
}

/** À appeler depuis une Server Action uniquement (écriture de cookie). */
export async function rememberReservation(entry: SavedReservation) {
  const others = (await savedReservations()).filter((saved) => saved.reference !== entry.reference);
  const value = Buffer.from(JSON.stringify([entry, ...others].slice(0, MAX_ENTRIES))).toString("base64url");
  (await cookies()).set(COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
