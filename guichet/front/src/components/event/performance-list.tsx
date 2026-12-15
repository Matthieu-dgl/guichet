"use client";

import { ChevronDown, MapPin, Ticket } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { MAX_SEATS } from "@/lib/booking-rules";

export type PerformanceItem = {
  id: string;
  day: string;
  month: string;
  weekday: string;
  time: string;
  venueName: string;
  city: string;
  address: string;
  status: "SCHEDULED" | "SOLD_OUT" | "CANCELLED";
  bookable: boolean;
  /** Places restantes, seulement quand il en reste peu */
  remaining: number | null;
  priceFrom: string | null;
  tiers: { label: string; price: string }[];
};

const STATUS_LABELS = { SOLD_OUT: "Complet", CANCELLED: "Annulée" } as const;

/** Liste des séances : chaque date se déplie pour révéler la grille tarifaire. */
export function PerformanceList({ items }: { items: PerformanceItem[] }) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  if (items.length === 0) {
    return (
      <p className="glass rounded-3xl p-6 text-white/60">
        Aucune date à venir pour le moment. Revenez bientôt !
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {items.map((item, index) => {
        const open = openId === item.id;
        const unavailable = item.status !== "SCHEDULED";
        return (
          <motion.li
            key={item.id}
            className="glass overflow-hidden rounded-[26px]"
            initial={{ opacity: 0, x: 32 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ type: "spring", stiffness: 160, damping: 22, delay: index * 0.06 }}
          >
            <button
              type="button"
              onClick={() => setOpenId(open ? null : item.id)}
              aria-expanded={open}
              className="flex w-full items-center gap-4 p-3 pr-5 text-left outline-none transition-colors hover:bg-white/4 focus-visible:bg-white/6 sm:gap-5"
            >
              <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white/8 text-center ring-1 ring-white/12">
                <div>
                  <p className="text-2xl font-semibold leading-none tabular-nums">{item.day}</p>
                  <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.18em] text-white/55">{item.month}</p>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium capitalize text-white">
                  {item.weekday} <span className="text-white/40">·</span> {item.time}
                </p>
                <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-white/55">
                  <MapPin className="size-3.5 shrink-0" />
                  {item.venueName} — {item.city}
                </p>
              </div>
              {unavailable ? (
                <span className="rounded-full bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200 ring-1 ring-rose-400/30">
                  {STATUS_LABELS[item.status as keyof typeof STATUS_LABELS]}
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  {item.remaining !== null && (
                    <span className="rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-100 ring-1 ring-amber-300/30">
                      Plus que {item.remaining}
                    </span>
                  )}
                  {item.priceFrom && <span className="hidden text-sm font-semibold sm:block">Dès {item.priceFrom}</span>}
                </span>
              )}
              <motion.span animate={{ rotate: open ? 180 : 0 }} className="text-white/50">
                <ChevronDown className="size-5" />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {open && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 240, damping: 30 }}
                >
                  <div className="border-t border-white/10 px-4 pb-4 pt-4 sm:px-5">
                    <p className="text-xs text-white/45">{item.address}</p>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {item.tiers.map((tier, i) => (
                        <motion.li
                          key={tier.label}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.05 + i * 0.05 }}
                          className="flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10"
                        >
                          <span className="text-sm text-white/80">{tier.label}</span>
                          <span className="font-semibold tabular-nums">{tier.price}</span>
                        </motion.li>
                      ))}
                    </ul>
                    <div className="mt-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                      <p className="text-xs text-white/45">
                        {item.bookable
                          ? item.remaining !== null
                            ? `Plus que ${item.remaining} place${item.remaining > 1 ? "s" : ""} pour cette séance.`
                            : `Jusqu'à ${MAX_SEATS} places par réservation.`
                          : "Cette séance ne peut plus être réservée."}
                      </p>
                      {item.bookable ? (
                        <motion.span whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}>
                          <Link
                            href={`/reserver/${item.id}`}
                            className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950 shadow-[0_12px_40px_-12px_rgba(196,181,253,0.8)]"
                          >
                            <Ticket className="size-4" /> Réserver
                          </Link>
                        </motion.span>
                      ) : (
                        <span className="flex cursor-not-allowed items-center gap-2 rounded-full bg-white/85 px-5 py-2.5 text-sm font-semibold text-night-950 opacity-50">
                          <Ticket className="size-4" /> Réserver
                        </span>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.li>
        );
      })}
    </ul>
  );
}
