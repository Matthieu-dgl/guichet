import { Star } from "lucide-react";

import { NOISE_TEXTURE } from "@/components/ui/noise";
import { CATEGORY_THEMES } from "@/lib/categories";
import type { Category } from "@/lib/types";

/** Hash FNV-1a : chaque événement obtient toujours la même composition. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TITLE_SIZES = {
  card: "text-[2.1rem]",
  stack: "text-[2.4rem]",
  hero: "text-5xl sm:text-6xl",
};

/**
 * Affiche générée à partir de la catégorie et du slug (dégradés, halos, anneaux, grain).
 * Pas d'image externe : le rendu fonctionne même sans accès internet dans le cluster.
 */
export function EventPoster({
  slug,
  title,
  subtitle,
  category,
  featured = false,
  variant = "card",
  className = "",
}: {
  slug: string;
  title: string;
  subtitle?: string | null;
  category: Category;
  featured?: boolean;
  variant?: keyof typeof TITLE_SIZES;
  className?: string;
}) {
  const theme = CATEGORY_THEMES[category];
  const [from, via, to] = theme.gradient;
  const h = hash(slug);
  const angle = h % 360;
  const glowX = 10 + (h % 55);
  const glowY = 8 + ((h >>> 6) % 40);
  const haloX = 35 + ((h >>> 11) % 55);
  const haloY = 40 + ((h >>> 16) % 45);
  const ring = 55 + ((h >>> 21) % 40);
  const Icon = theme.Icon;

  return (
    <div
      className={`relative isolate overflow-hidden ${className}`}
      style={{ background: `linear-gradient(${angle}deg, ${from}, ${via} 55%, ${to})` }}
    >
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at ${glowX}% ${glowY}%, rgba(255,255,255,0.38), transparent 36%), radial-gradient(circle at ${haloX}% ${haloY}%, ${to}, transparent 48%)`,
        }}
      />
      <div
        className="absolute aspect-square rounded-full border border-white/30"
        style={{ width: `${ring}%`, left: `${haloX - ring / 2}%`, top: `${glowY + 4}%` }}
      />
      <div
        className="absolute aspect-square rounded-full border border-white/12"
        style={{ width: `${ring * 1.55}%`, left: `${haloX - (ring * 1.55) / 2}%`, top: `${glowY - 12}%` }}
      />
      <div className="absolute inset-0 opacity-35 mix-blend-overlay" style={{ backgroundImage: NOISE_TEXTURE }} />
      <div className="absolute inset-x-0 bottom-0 h-3/4 bg-linear-to-t from-black/75 via-black/25 to-transparent" />

      <div className="absolute left-3.5 top-3.5 flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/90 ring-1 ring-white/20 backdrop-blur-md">
        <Icon className="size-3.5" strokeWidth={2.2} />
        {theme.label}
      </div>
      {featured && (
        <div className="absolute right-3.5 top-3.5 flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-night-950">
          <Star className="size-3 fill-current" /> À la une
        </div>
      )}

      <div className="absolute inset-x-4 bottom-4">
        <p className={`font-display leading-[0.92] tracking-tight text-white ${TITLE_SIZES[variant]}`}>{title}</p>
        {subtitle && <p className="mt-2 line-clamp-1 text-sm text-white/75">{subtitle}</p>}
      </div>
    </div>
  );
}
