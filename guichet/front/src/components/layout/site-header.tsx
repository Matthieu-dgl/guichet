"use client";

import { Ticket } from "lucide-react";
import { motion, useScroll, useTransform } from "motion/react";
import Link from "next/link";

const LINKS = [
  { href: "/?categorie=CONCERT#programmation", label: "Concerts" },
  { href: "/?categorie=THEATRE#programmation", label: "Théâtre" },
  { href: "/?categorie=COMEDY#programmation", label: "Humour" },
  { href: "/?categorie=FESTIVAL#programmation", label: "Festivals" },
];

/** Barre de navigation transparente qui se "givre" en défilant. */
export function SiteHeader() {
  const { scrollY } = useScroll();
  const background = useTransform(scrollY, [0, 140], ["rgba(10, 12, 30, 0)", "rgba(10, 12, 30, 0.55)"]);
  const border = useTransform(scrollY, [0, 140], ["rgba(255, 255, 255, 0)", "rgba(255, 255, 255, 0.12)"]);
  const blur = useTransform(scrollY, [0, 140], ["blur(0px) saturate(100%)", "blur(22px) saturate(170%)"]);
  const shadow = useTransform(scrollY, [0, 140], ["0 0 0 rgba(0,0,0,0)", "0 20px 50px -25px rgba(0,0,0,0.8)"]);

  return (
    <motion.header
      className="fixed inset-x-0 top-0 z-50 px-4 pt-4"
      initial={{ y: -48, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 160, damping: 22, delay: 0.1 }}
    >
      <motion.nav
        aria-label="Navigation principale"
        className="mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-full border px-3 py-2.5 sm:px-5"
        style={{
          backgroundColor: background,
          borderColor: border,
          backdropFilter: blur,
          WebkitBackdropFilter: blur,
          boxShadow: shadow,
        }}
      >
        <Link href="/" className="group flex items-center gap-2.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-violet-300/70">
          <motion.span
            className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-violet-500 via-fuchsia-500 to-rose-400 shadow-[0_8px_30px_-6px_rgba(192,38,211,0.7)]"
            whileHover={{ rotate: -12, scale: 1.08 }}
          >
            <Ticket className="size-4.5 text-white" strokeWidth={2.2} />
          </motion.span>
          <span className="font-display text-2xl tracking-tight">Guichet</span>
        </Link>

        <ul className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="rounded-full px-4 py-2 text-sm text-white/70 transition-colors hover:bg-white/8 hover:text-white"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1">
          <Link
            href="/#programmation"
            className="hidden rounded-full px-4 py-2 text-sm text-white/70 transition-colors hover:bg-white/8 hover:text-white sm:block"
          >
            Programmation
          </Link>
          <Link
            href="/reservations"
            className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white transition-transform hover:scale-[1.03]"
          >
            <Ticket className="size-4" /> Mes réservations
          </Link>
        </div>
      </motion.nav>
    </motion.header>
  );
}
