import { formatPrice, formatShortDate, formatTime } from "./format";
import type { Category, EventSummary } from "./types";

/** Données d'une carte d'événement, déjà mises en forme côté serveur. */
export type EventCardData = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: Category;
  featured: boolean;
  dateLabel: string | null;
  venueLabel: string | null;
  city: string | null;
  priceLabel: string | null;
  otherDates: number;
};

export function toCardData(event: EventSummary): EventCardData {
  const next = event.nextPerformance;
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    subtitle: event.subtitle,
    category: event.category,
    featured: event.featured,
    dateLabel: next ? `${formatShortDate(next.startsAt)} · ${formatTime(next.startsAt)}` : null,
    venueLabel: next?.venueName ?? null,
    city: next?.city ?? null,
    priceLabel: event.minPriceCents === null ? null : `Dès ${formatPrice(event.minPriceCents, event.currency)}`,
    otherDates: Math.max(0, event.upcomingPerformances - 1),
  };
}
