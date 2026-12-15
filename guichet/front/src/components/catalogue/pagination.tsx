"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";

import { useCatalogueNavigation } from "./navigation";

/** page : 0-based (API) ; l'URL affiche ?page=2. */
export function Pagination({ page, totalPages }: { page: number; totalPages: number }) {
  const searchParams = useSearchParams();
  const { navigate } = useCatalogueNavigation();

  if (totalPages <= 1) {
    return null;
  }

  function go(target: number) {
    const params = new URLSearchParams(searchParams);
    if (target === 0) {
      params.delete("page");
    } else {
      params.set("page", String(target + 1));
    }
    const query = params.toString();
    navigate(query ? `/?${query}` : "/", { scrollTo: "programmation" });
  }

  return (
    <nav aria-label="Pagination" className="mt-12 flex items-center justify-center gap-3">
      <PageButton disabled={page === 0} onClick={() => go(page - 1)} label="Page précédente">
        <ArrowLeft className="size-4" />
      </PageButton>
      <span className="glass rounded-full px-5 py-2.5 text-sm tabular-nums text-white/70">
        Page <strong className="text-white">{page + 1}</strong> / {totalPages}
      </span>
      <PageButton disabled={page >= totalPages - 1} onClick={() => go(page + 1)} label="Page suivante">
        <ArrowRight className="size-4" />
      </PageButton>
    </nav>
  );
}

function PageButton({
  children,
  disabled,
  onClick,
  label,
}: {
  children: React.ReactNode;
  disabled: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      whileHover={disabled ? undefined : { scale: 1.08 }}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      className="glass grid size-11 place-items-center rounded-full text-white disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </motion.button>
  );
}
