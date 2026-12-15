"use client";

import { Loader2, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { catalogueHref, useCatalogueNavigation } from "./navigation";

/** Recherche plein texte ; le formulaire est recréé quand ?q change (bouton "effacer", liens...). */
export function SearchBar() {
  const searchParams = useSearchParams();
  const query = searchParams.get("q") ?? "";
  return <SearchForm key={query} initialQuery={query} searchParams={searchParams} />;
}

function SearchForm({ initialQuery, searchParams }: { initialQuery: string; searchParams: URLSearchParams }) {
  const { navigate, isPending } = useCatalogueNavigation();
  const [value, setValue] = useState(initialQuery);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(catalogueHref(searchParams, "q", value.trim() || null), { scrollTo: "programmation" });
  }

  function clear() {
    setValue("");
    navigate(catalogueHref(searchParams, "q", null));
  }

  return (
    <SearchShell onSubmit={submit}>
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Un artiste, un spectacle, un festival…"
        aria-label="Rechercher un événement"
        maxLength={100}
        className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-white/40"
      />
      <AnimatePresence>
        {value && (
          <motion.button
            type="button"
            onClick={clear}
            aria-label="Effacer la recherche"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            className="grid size-8 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </motion.button>
        )}
      </AnimatePresence>
      <SubmitButton pending={isPending} />
    </SearchShell>
  );
}

/** Même apparence, sans interactivité, pendant le chargement de la page. */
export function SearchBarFallback() {
  return (
    <SearchShell>
      <span className="flex-1 text-base text-white/40">Un artiste, un spectacle, un festival…</span>
      <SubmitButton pending={false} />
    </SearchShell>
  );
}

function SearchShell({
  children,
  onSubmit,
}: {
  children: React.ReactNode;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form
      role="search"
      onSubmit={onSubmit}
      className="glass-strong flex w-full max-w-xl items-center gap-3 rounded-full p-2 pl-5 transition-shadow focus-within:shadow-[0_0_0_4px_rgba(196,181,253,0.18),0_30px_80px_-30px_rgba(0,0,0,0.7)]"
    >
      <Search className="size-5 shrink-0 text-white/50" />
      {children}
    </form>
  );
}

function SubmitButton({ pending }: { pending: boolean }) {
  return (
    <motion.button
      type="submit"
      whileHover={{ scale: 1.04 }}
      whileTap={{ scale: 0.96 }}
      className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-night-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.6)]"
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      Rechercher
    </motion.button>
  );
}
