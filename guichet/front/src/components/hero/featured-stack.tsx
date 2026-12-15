"use client";

import { CalendarDays } from "lucide-react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { EventPoster } from "@/components/event-poster";
import type { EventCardData } from "@/lib/view-models";

const SPRING = { stiffness: 90, damping: 20 };

/**
 * Pile 3D des événements à la une : elle pivote avec la souris (sur toute la fenêtre)
 * et se déploie en éventail au survol.
 */
export function FeaturedStack({ events }: { events: EventCardData[] }) {
  const reduce = useReducedMotion();
  const [spread, setSpread] = useState(false);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateY = useSpring(useTransform(mx, [-1, 1], [-18, 18]), SPRING);
  const rotateX = useSpring(useTransform(my, [-1, 1], [12, -12]), SPRING);

  useEffect(() => {
    if (reduce) {
      return;
    }
    function onMove(event: PointerEvent) {
      mx.set((event.clientX / window.innerWidth) * 2 - 1);
      my.set((event.clientY / window.innerHeight) * 2 - 1);
    }
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [mx, my, reduce]);

  const cards = events.slice(0, 3);
  const middle = (cards.length - 1) / 2;
  // La carte centrale est rendue en dernier : elle reste devant même sans 3D
  const ordered = cards
    .map((event, i) => ({ event, offset: i - middle, index: i }))
    .sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));

  return (
    <div
      className="relative mx-auto h-[500px] w-full max-w-[560px]"
      style={{ perspective: 1400 }}
      onPointerEnter={() => setSpread(true)}
      onPointerLeave={() => setSpread(false)}
    >
      <div className="absolute inset-x-12 bottom-6 h-24 rounded-full bg-violet-500/30 blur-3xl" />
      <motion.div className="absolute inset-0" style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}>
        {ordered.map(({ event, offset, index: i }) => {
          const depth = 1 - Math.abs(offset);
          const showCaption = spread || offset === 0;
          return (
            <motion.div
              key={event.id}
              className="absolute left-1/2 top-1/2 -ml-[125px] -mt-[190px] w-[250px]"
              style={{ transformStyle: "preserve-3d" }}
              initial={{ opacity: 0, y: 120, rotateZ: 0, z: -200 }}
              animate={{
                opacity: 1,
                x: offset * (spread ? 180 : 125),
                y: Math.abs(offset) * (spread ? 10 : 34),
                rotateZ: offset * (spread ? 7 : 10),
                z: depth * 120 - (spread ? 0 : 50),
              }}
              transition={{ type: "spring", stiffness: 110, damping: 17, delay: spread ? 0 : 0.35 + i * 0.12 }}
            >
              <motion.div
                animate={{ y: [0, -14, 0] }}
                transition={{ duration: 6 + i * 1.3, repeat: Infinity, ease: "easeInOut", delay: i * 0.7 }}
              >
                <Link
                  href={`/evenements/${event.slug}`}
                  className="glass-strong block rounded-[26px] p-2.5 outline-none transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-violet-300/70"
                >
                  <EventPoster
                    slug={event.slug}
                    title={event.title}
                    subtitle={event.subtitle}
                    category={event.category}
                    variant="stack"
                    className="aspect-[4/5.2] rounded-[20px]"
                  />
                  {event.dateLabel && (
                    <motion.p
                      className="flex items-center gap-2 px-2 pb-1 pt-3 text-xs font-medium text-white/80"
                      animate={{ opacity: showCaption ? 1 : 0 }}
                      transition={{ duration: 0.25 }}
                    >
                      <CalendarDays className="size-3.5 text-violet-300" />
                      <span className="first-letter:uppercase">{event.dateLabel}</span>
                      <span className="ml-auto text-white/50">{event.city}</span>
                    </motion.p>
                  )}
                </Link>
              </motion.div>
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}
