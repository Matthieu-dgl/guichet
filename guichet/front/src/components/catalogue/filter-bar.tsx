"use client";

import { MapPin } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import { CATEGORY_THEMES } from "@/lib/categories";
import type { CategoryCount } from "@/lib/types";

import { catalogueHref, useCatalogueNavigation } from "./navigation";

export function FilterBar({ categories, cities }: { categories: CategoryCount[]; cities: string[] }) {
  const searchParams = useSearchParams();
  const { navigate } = useCatalogueNavigation();
  const activeCategory = searchParams.get("categorie")?.toUpperCase() ?? null;
  const activeCity = searchParams.get("ville");
  const total = categories.reduce((sum, c) => sum + c.upcomingEvents, 0);

  const select = (key: string, value: string | null) => navigate(catalogueHref(searchParams, key, value));

  return (
    <div className="glass space-y-4 rounded-[28px] p-3 sm:p-4">
      <LayoutGroup id="categories">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Catégories">
          <Chip layoutId="category-pill" active={!activeCategory} onClick={() => select("categorie", null)}>
            Tout <Count value={total} active={!activeCategory} />
          </Chip>
          {categories.map((category) => {
            const { Icon } = CATEGORY_THEMES[category.code];
            const active = activeCategory === category.code;
            return (
              <Chip
                key={category.code}
                layoutId="category-pill"
                active={active}
                disabled={category.upcomingEvents === 0}
                onClick={() => select("categorie", category.code)}
              >
                <Icon className="size-4" />
                {category.label}
                <Count value={category.upcomingEvents} active={active} />
              </Chip>
            );
          })}
        </div>
      </LayoutGroup>

      <div className="h-px bg-linear-to-r from-transparent via-white/12 to-transparent" />

      <LayoutGroup id="cities">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Villes">
          <span className="flex items-center gap-1.5 px-2 text-xs font-medium uppercase tracking-[0.18em] text-white/40">
            <MapPin className="size-3.5" /> Ville
          </span>
          <Chip layoutId="city-pill" size="sm" active={!activeCity} onClick={() => select("ville", null)}>
            Partout
          </Chip>
          {cities.map((city) => (
            <Chip
              key={city}
              layoutId="city-pill"
              size="sm"
              active={activeCity?.toLowerCase() === city.toLowerCase()}
              onClick={() => select("ville", city)}
            >
              {city}
            </Chip>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}

function Chip({
  active,
  children,
  onClick,
  layoutId,
  disabled = false,
  size = "md",
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
  layoutId: string;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      whileTap={{ scale: 0.95 }}
      className={`relative rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet-300/70 disabled:cursor-not-allowed disabled:opacity-35 ${
        size === "sm" ? "px-3.5 py-1.5 text-[13px]" : "px-4 py-2.5 text-sm"
      }`}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          className="absolute inset-0 rounded-full bg-white shadow-[0_0_32px_-4px_rgba(196,181,253,0.65)]"
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        />
      )}
      <span
        className={`relative z-10 flex items-center gap-2 font-medium ${
          active ? "text-night-950" : "text-white/70 hover:text-white"
        }`}
      >
        {children}
      </span>
    </motion.button>
  );
}

function Count({ value, active }: { value: number; active: boolean }) {
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
        active ? "bg-night-950/10 text-night-950/70" : "bg-white/10 text-white/55"
      }`}
    >
      {value}
    </span>
  );
}
