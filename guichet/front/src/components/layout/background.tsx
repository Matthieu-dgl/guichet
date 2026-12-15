"use client";

import { motion } from "motion/react";

import { NOISE_TEXTURE } from "@/components/ui/noise";

const BLOBS = [
  {
    className: "left-[-12%] top-[-18%] size-[58vw] bg-violet-600/45",
    animate: { x: [0, 90, -30, 0], y: [0, 70, 30, 0], scale: [1, 1.12, 0.94, 1] },
    duration: 28,
  },
  {
    className: "right-[-18%] top-[6%] size-[52vw] bg-fuchsia-500/30",
    animate: { x: [0, -80, 40, 0], y: [0, 40, -50, 0], scale: [1, 0.92, 1.1, 1] },
    duration: 34,
  },
  {
    className: "left-[18%] bottom-[-28%] size-[62vw] bg-cyan-500/25",
    animate: { x: [0, 60, -70, 0], y: [0, -60, 10, 0], scale: [1, 1.08, 0.96, 1] },
    duration: 40,
  },
  {
    className: "right-[2%] bottom-[-6%] size-[34vw] bg-amber-400/15",
    animate: { x: [0, -50, 30, 0], y: [0, -30, 40, 0], scale: [1, 1.15, 0.9, 1] },
    duration: 31,
  },
];

/** Fond "aurore" : nappes de couleur floutées qui dérivent lentement derrière le verre. */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-night-950">
      {BLOBS.map((blob, i) => (
        <motion.div
          key={i}
          className={`absolute rounded-full blur-[120px] will-change-transform ${blob.className}`}
          animate={blob.animate}
          transition={{ duration: blob.duration, repeat: Infinity, ease: "easeInOut" }}
        />
      ))}
      <div
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "linear-gradient(rgb(255 255 255 / 0.035) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.035) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage: "radial-gradient(ellipse at 50% 30%, black 20%, transparent 70%)",
          WebkitMaskImage: "radial-gradient(ellipse at 50% 30%, black 20%, transparent 70%)",
        }}
      />
      <div className="absolute inset-0 opacity-[0.08] mix-blend-overlay" style={{ backgroundImage: NOISE_TEXTURE }} />
    </div>
  );
}
