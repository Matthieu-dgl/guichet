import { isCategory } from "./categories";
import type { Category } from "./types";

type RawParams = Record<string, string | string[] | undefined>;

export type CatalogueFilters = {
  category?: Category;
  city?: string;
  q?: string;
  /** 0-based pour l'API ; l'URL affiche ?page=2 pour la deuxième page */
  page: number;
};

/** Lit les filtres de l'URL (?categorie=CONCERT&ville=Lyon&q=...&page=2), en ignorant les valeurs invalides. */
export function parseFilters(params: RawParams): CatalogueFilters {
  const first = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const category = first("categorie")?.toUpperCase();
  const page = Number.parseInt(first("page") ?? "1", 10);
  return {
    category: isCategory(category) ? category : undefined,
    city: first("ville")?.slice(0, 100),
    q: first("q")?.slice(0, 100),
    page: Number.isFinite(page) && page > 1 ? page - 1 : 0,
  };
}

export function hasActiveFilters(filters: CatalogueFilters) {
  return Boolean(filters.category || filters.city || filters.q);
}
