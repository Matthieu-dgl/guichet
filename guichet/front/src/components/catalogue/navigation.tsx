"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useMemo, useTransition, type ReactNode } from "react";

type CatalogueNavigation = {
  isPending: boolean;
  navigate: (href: string, options?: { scrollTo?: string }) => void;
};

const NavigationContext = createContext<CatalogueNavigation>({
  isPending: false,
  navigate: () => {},
});

/**
 * Les filtres, la recherche et la pagination partagent une même transition :
 * la grille s'estompe pendant le chargement au lieu d'afficher un squelette.
 */
export function CatalogueNavigationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const navigate = useCallback(
    (href: string, options?: { scrollTo?: string }) => {
      startTransition(() => router.push(href, { scroll: false }));
      if (options?.scrollTo) {
        document.getElementById(options.scrollTo)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [router],
  );

  const value = useMemo(() => ({ isPending, navigate }), [isPending, navigate]);
  return <NavigationContext value={value}>{children}</NavigationContext>;
}

export function useCatalogueNavigation() {
  return use(NavigationContext);
}

/** URL du catalogue avec un paramètre modifié (et retour en première page). */
export function catalogueHref(current: URLSearchParams, key: string, value: string | null) {
  const params = new URLSearchParams(current);
  if (value) {
    params.set(key, value);
  } else {
    params.delete(key);
  }
  params.delete("page");
  const query = params.toString();
  return query ? `/?${query}` : "/";
}
