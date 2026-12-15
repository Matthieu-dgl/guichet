import { Sparkles } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { EventGrid } from "@/components/catalogue/event-grid";
import { FilterBar } from "@/components/catalogue/filter-bar";
import { CatalogueNavigationProvider } from "@/components/catalogue/navigation";
import { Pagination } from "@/components/catalogue/pagination";
import { SearchBar, SearchBarFallback } from "@/components/catalogue/search-bar";
import { FeaturedStack } from "@/components/hero/featured-stack";
import { HeroTitle } from "@/components/hero/hero-title";
import { CountUp } from "@/components/motion/count-up";
import { Reveal } from "@/components/motion/reveal";
import { EventGridSkeleton, FeaturedStackSkeleton, FilterBarSkeleton } from "@/components/ui/skeletons";
import { getCategories, getCities, getEvents } from "@/lib/catalogue";
import { CATEGORY_THEMES } from "@/lib/categories";
import { hasActiveFilters, parseFilters } from "@/lib/search-params";
import { toCardData } from "@/lib/view-models";

const PAGE_SIZE = 9;

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <CatalogueNavigationProvider>
      <section className="relative pb-20 pt-36 lg:pt-44">
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <Reveal y={12}>
              <p className="glass mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium uppercase tracking-[0.2em] text-white/70">
                <Sparkles className="size-3.5 text-fuchsia-300" /> Concerts · Théâtre · Humour · Opéra
              </p>
            </Reveal>
            <HeroTitle />
            <Reveal delay={0.5}>
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-white/65">
                Trouvez la prochaine soirée qui vous fera vibrer : des grandes salles aux théâtres de quartier,
                toute la programmation est ici.
              </p>
            </Reveal>
            <Reveal delay={0.65} className="mt-9">
              <Suspense fallback={<SearchBarFallback />}>
                <SearchBar />
              </Suspense>
            </Reveal>
            <Suspense fallback={<div className="mt-9 h-12" />}>
              <HeroStats />
            </Suspense>
          </div>
          <div className="hidden md:block">
            <Suspense fallback={<FeaturedStackSkeleton />}>
              <Featured />
            </Suspense>
          </div>
        </div>
      </section>

      <section id="programmation" className="mx-auto max-w-7xl scroll-mt-28 px-6 pb-32">
        <Reveal>
          <h2 className="font-display text-5xl tracking-tight sm:text-6xl">La programmation</h2>
          <p className="mt-3 max-w-2xl text-white/60">
            Filtrez par univers ou par ville, les événements sont classés par date.
          </p>
        </Reveal>
        <div className="mt-8">
          <Suspense fallback={<FilterBarSkeleton />}>
            <Filters />
          </Suspense>
        </div>
        <div className="mt-10">
          <Suspense fallback={<EventGridSkeleton />}>
            <Results searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </CatalogueNavigationProvider>
  );
}

async function HeroStats() {
  const [categories, cities] = await Promise.all([getCategories(), getCities()]);
  const events = categories.reduce((sum, c) => sum + c.upcomingEvents, 0);
  const stats = [
    { value: events, label: "événements à l'affiche" },
    { value: cities.length, label: cities.length > 1 ? "villes" : "ville" },
    { value: categories.filter((c) => c.upcomingEvents > 0).length, label: "univers" },
  ];
  return (
    <Reveal delay={0.8} className="mt-9 flex flex-wrap gap-3">
      {stats.map((stat) => (
        <div key={stat.label} className="glass flex items-baseline gap-2 rounded-2xl px-4 py-3">
          <span className="text-2xl font-semibold tabular-nums">
            <CountUp value={stat.value} />
          </span>
          <span className="text-sm text-white/55">{stat.label}</span>
        </div>
      ))}
    </Reveal>
  );
}

async function Featured() {
  const { items } = await getEvents({ featured: true, size: 3 });
  if (items.length === 0) {
    return null;
  }
  return <FeaturedStack events={items.map(toCardData)} />;
}

async function Filters() {
  const [categories, cities] = await Promise.all([getCategories(), getCities()]);
  return <FilterBar categories={categories} cities={cities} />;
}

async function Results({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const filters = parseFilters(await searchParams);
  const result = await getEvents({ ...filters, size: PAGE_SIZE });
  const filtered = hasActiveFilters(filters);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-sm text-white/60">
        <p>
          <strong className="text-white">{result.totalItems}</strong>{" "}
          {result.totalItems > 1 ? "événements" : "événement"}
          {filters.category && <> · {CATEGORY_THEMES[filters.category].label}</>}
          {filters.city && <> · {filters.city}</>}
          {filters.q && <> · « {filters.q} »</>}
        </p>
        {filtered && (
          <Link href="/#programmation" scroll={false} className="text-violet-200 underline-offset-4 hover:underline">
            Réinitialiser les filtres
          </Link>
        )}
      </div>

      {result.items.length === 0 ? (
        <Reveal>
          <div className="glass mx-auto max-w-lg rounded-[32px] p-10 text-center">
            <p className="font-display text-3xl">Rien à l&apos;affiche…</p>
            <p className="mt-3 text-white/60">Aucun événement ne correspond à ces critères pour le moment.</p>
            <Link
              href="/#programmation"
              scroll={false}
              className="mt-6 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950"
            >
              Voir toute la programmation
            </Link>
          </div>
        </Reveal>
      ) : (
        <EventGrid events={result.items.map(toCardData)} />
      )}

      <Pagination page={result.page} totalPages={result.totalPages} />
    </>
  );
}
