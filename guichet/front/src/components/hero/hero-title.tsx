"use client";

import { motion, type Variants } from "motion/react";

const LINES: { word: string; accent?: boolean }[][] = [
  [{ word: "Vivez" }, { word: "la" }, { word: "scène," }],
  [{ word: "en", accent: true }, { word: "vrai.", accent: true }],
];

const container: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } },
};

const word: Variants = {
  hidden: { opacity: 0, y: "0.6em", rotateX: -60, filter: "blur(12px)" },
  visible: {
    opacity: 1,
    y: 0,
    rotateX: 0,
    filter: "blur(0px)",
    transition: { type: "spring", stiffness: 120, damping: 16 },
  },
};

/** Titre révélé mot par mot, avec une légère rotation 3D. */
export function HeroTitle() {
  return (
    <motion.h1
      className="text-[clamp(3.2rem,7.5vw,6.6rem)] font-semibold leading-[0.95] tracking-[-0.04em]"
      style={{ perspective: 800 }}
      variants={container}
      initial="hidden"
      animate="visible"
    >
      {LINES.map((line, i) => (
        <span key={i} className="block">
          {line.map(({ word: text, accent }) => (
            <motion.span
              key={text}
              variants={word}
              className={`mr-[0.22em] inline-block origin-bottom ${
                accent ? "font-display pr-[0.05em] font-normal italic tracking-normal text-gradient" : ""
              }`}
            >
              {text}
            </motion.span>
          ))}
        </span>
      ))}
    </motion.h1>
  );
}
