"use client";

import { AnimatePresence, motion } from "motion/react";

import type { EventCardData } from "@/lib/view-models";

import { EventCard } from "./event-card";
import { useCatalogueNavigation } from "./navigation";

/** Grille animée : les cartes entrent en cascade et se réorganisent quand les filtres changent. */
export function EventGrid({ events }: { events: EventCardData[] }) {
  const { isPending } = useCatalogueNavigation();

  return (
    <motion.ul
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      animate={{ opacity: isPending ? 0.45 : 1, filter: isPending ? "saturate(0.6)" : "saturate(1)" }}
      transition={{ duration: 0.3 }}
      aria-busy={isPending}
    >
      <AnimatePresence mode="popLayout">
        {events.map((event, index) => (
          <motion.li
            key={event.id}
            layout
            initial={{ opacity: 0, y: 32, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ type: "spring", stiffness: 200, damping: 26, delay: Math.min(index, 8) * 0.06 }}
          >
            <EventCard event={event} />
          </motion.li>
        ))}
      </AnimatePresence>
    </motion.ul>
  );
}
