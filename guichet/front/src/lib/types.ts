export type Category = "CONCERT" | "THEATRE" | "COMEDY" | "OPERA" | "DANCE" | "FESTIVAL";

export type Page<T> = {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
};

export type NextPerformance = {
  id: string;
  startsAt: string;
  venueName: string;
  city: string;
};

export type EventSummary = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  category: Category;
  categoryLabel: string;
  imageUrl: string | null;
  featured: boolean;
  nextPerformance: NextPerformance | null;
  upcomingPerformances: number;
  cities: string[];
  minPriceCents: number | null;
  currency: string;
};

export type Venue = {
  id: string;
  name: string;
  address: string;
  postalCode: string;
  city: string;
  capacity: number;
};

export type PriceTier = { label: string; priceCents: number };

export type PerformanceStatus = "SCHEDULED" | "SOLD_OUT" | "CANCELLED";

export type Performance = {
  id: string;
  startsAt: string;
  status: PerformanceStatus;
  venue: Venue;
  priceTiers: PriceTier[];
  minPriceCents: number | null;
};

export type EventDetails = {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  category: Category;
  categoryLabel: string;
  status: "DRAFT" | "PUBLISHED" | "CANCELLED";
  durationMinutes: number | null;
  minAge: number | null;
  imageUrl: string | null;
  featured: boolean;
  minPriceCents: number | null;
  currency: string;
  performances: Performance[];
};

export type CategoryCount = {
  code: Category;
  label: string;
  upcomingEvents: number;
};

/** Une séance seule et son événement (GET /api/v1/performances/{id} du catalogue). */
export type PerformanceDetails = {
  id: string;
  startsAt: string;
  status: PerformanceStatus;
  venue: Venue;
  priceTiers: PriceTier[];
  minPriceCents: number | null;
  currency: string;
  event: {
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    category: Category;
    categoryLabel: string;
    status: EventDetails["status"];
  };
};

/** En attente de paiement (places bloquées), confirmée, annulée, ou expirée faute de paiement. */
export type ReservationStatus = "PENDING_PAYMENT" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

export type Reservation = {
  reference: string;
  status: ReservationStatus;
  performanceId: string;
  eventSlug: string;
  eventTitle: string;
  venueName: string;
  venueAddress: string;
  venueCity: string;
  startsAt: string;
  customer: { firstName: string; lastName: string; email: string };
  lines: { label: string; unitPriceCents: number; quantity: number; subtotalCents: number }[];
  seats: number;
  totalCents: number;
  currency: string;
  createdAt: string;
  cancelledAt: string | null;
  /** Fin du blocage des places tant que le paiement n'est pas fait */
  expiresAt: string | null;
  paidAt: string | null;
  refunded: boolean;
  payable: boolean;
  cancellable: boolean;
};

/** Formulaire de paiement : clientSecret (Stripe) seulement tant que la réservation est payable. */
export type PaymentSession = {
  reference: string;
  status: string;
  clientSecret: string | null;
  amountCents: number;
  currency: string;
  expiresAt: string | null;
};

export type ReservationRequest = {
  performanceId: string;
  customer: { firstName: string; lastName: string; email: string };
  items: { tier: string; quantity: number }[];
};
