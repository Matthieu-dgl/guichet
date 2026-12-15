import { connection } from "next/server";

import type { Category, CategoryCount, EventDetails, EventSummary, Page, PerformanceDetails } from "./types";

/**
 * Client du service catalogue. Appelé uniquement côté serveur : l'URL interne
 * (service Kubernetes) n'est jamais exposée au navigateur.
 */
function baseUrl() {
  return process.env.CATALOGUE_API_URL ?? "http://localhost:8080";
}

async function request<T>(path: string): Promise<T | null> {
  // Données fraîches à chaque requête : rien n'est appelé pendant le build
  await connection();

  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, { headers: { Accept: "application/json" } });
  } catch (cause) {
    throw new Error(`Service catalogue injoignable (${baseUrl()})`, { cause });
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Service catalogue : HTTP ${response.status} sur ${path}`);
  }
  return (await response.json()) as T;
}

export type EventFilters = {
  category?: Category;
  city?: string;
  q?: string;
  featured?: boolean;
  page?: number;
  size?: number;
};

export async function getEvents(filters: EventFilters = {}): Promise<Page<EventSummary>> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") {
      params.set(key, String(value));
    }
  }
  const page = await request<Page<EventSummary>>(`/api/v1/events?${params}`);
  return page ?? { items: [], page: 0, size: 0, totalItems: 0, totalPages: 0 };
}

export function getEvent(slug: string): Promise<EventDetails | null> {
  return request<EventDetails>(`/api/v1/events/${encodeURIComponent(slug)}`);
}

/** Une séance, même passée ; null si elle n'existe pas. */
export function getPerformance(id: string): Promise<PerformanceDetails | null> {
  return request<PerformanceDetails>(`/api/v1/performances/${encodeURIComponent(id)}`);
}

export async function getCategories(): Promise<CategoryCount[]> {
  return (await request<CategoryCount[]>("/api/v1/categories")) ?? [];
}

export async function getCities(): Promise<string[]> {
  return (await request<string[]>("/api/v1/cities")) ?? [];
}
