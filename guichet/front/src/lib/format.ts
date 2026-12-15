/** Mise en forme française, toujours à l'heure de Paris (identique serveur et navigateur). */
const TIME_ZONE = "Europe/Paris";

export function formatPrice(cents: number, currency = "EUR") {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

function part(iso: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, ...options }).format(new Date(iso));
}

/** "20h00" */
export function formatTime(iso: string) {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const hour = parts.find((p) => p.type === "hour")?.value ?? "";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "";
  return `${hour}h${minute}`;
}

/** "sam. 20 déc." */
export function formatShortDate(iso: string) {
  return part(iso, { weekday: "short", day: "numeric", month: "short" });
}

/** "samedi 20 décembre 2026" */
export function formatLongDate(iso: string) {
  return part(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function dateParts(iso: string) {
  return {
    day: part(iso, { day: "2-digit" }),
    month: part(iso, { month: "short" }).replace(".", ""),
    weekday: part(iso, { weekday: "long" }),
  };
}

/** 165 -> "2h45", 90 -> "1h30", 45 -> "45 min" */
export function formatDuration(minutes: number) {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** "jeudi 24 décembre" -> "Jeudi 24 décembre" (la classe CSS capitalize toucherait chaque mot) */
export function capitalizeFirst(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
