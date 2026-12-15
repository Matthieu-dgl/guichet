import { Crown, Drama, Footprints, Laugh, Music2, PartyPopper, type LucideIcon } from "lucide-react";

import type { Category } from "./types";

export type CategoryTheme = {
  label: string;
  Icon: LucideIcon;
  /** Dégradé des affiches générées */
  gradient: [string, string, string];
};

export const CATEGORY_THEMES: Record<Category, CategoryTheme> = {
  CONCERT: { label: "Concert", Icon: Music2, gradient: ["#6d28d9", "#c026d3", "#fb7185"] },
  THEATRE: { label: "Théâtre", Icon: Drama, gradient: ["#9a3412", "#e11d48", "#4c0519"] },
  COMEDY: { label: "Humour", Icon: Laugh, gradient: ["#f59e0b", "#f97316", "#be185d"] },
  OPERA: { label: "Opéra", Icon: Crown, gradient: ["#9f1239", "#6d28d9", "#1e1b4b"] },
  DANCE: { label: "Danse", Icon: Footprints, gradient: ["#0891b2", "#6366f1", "#a855f7"] },
  FESTIVAL: { label: "Festival", Icon: PartyPopper, gradient: ["#047857", "#06b6d4", "#4f46e5"] },
};

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && value in CATEGORY_THEMES;
}
