"use client";

import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import type { PointerEvent, ReactNode } from "react";

const SPRING = { stiffness: 170, damping: 18, mass: 0.6 };

/**
 * Inclinaison 3D qui suit le pointeur, avec un reflet lumineux.
 * Les enfants peuvent se détacher en profondeur avec style={{ transform: "translateZ(40px)" }}.
 */
export function Tilt({
  children,
  className = "",
  innerClassName = "",
  max = 10,
  scale = 1.02,
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  max?: number;
  scale?: number;
}) {
  const reduce = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(py, [0, 1], [max, -max]), SPRING);
  const rotateY = useSpring(useTransform(px, [0, 1], [-max, max]), SPRING);
  const glareX = useTransform(px, (v) => `${v * 100}%`);
  const glareY = useTransform(py, (v) => `${v * 100}%`);
  const glare = useMotionTemplate`radial-gradient(circle at ${glareX} ${glareY}, rgba(255,255,255,0.26), transparent 55%)`;
  const glareOpacity = useSpring(0, SPRING);

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    if (reduce || event.pointerType !== "mouse") {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    px.set((event.clientX - rect.left) / rect.width);
    py.set((event.clientY - rect.top) / rect.height);
    glareOpacity.set(1);
  }

  function handleLeave() {
    px.set(0.5);
    py.set(0.5);
    glareOpacity.set(0);
  }

  return (
    <div className={className} style={{ perspective: 1100 }} onPointerMove={handleMove} onPointerLeave={handleLeave}>
      <motion.div
        className={`relative h-full ${innerClassName}`}
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        whileHover={reduce ? undefined : { scale }}
        transition={{ type: "spring", stiffness: 260, damping: 22 }}
      >
        {children}
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{ background: glare, opacity: glareOpacity, transform: "translateZ(70px)" }}
        />
      </motion.div>
    </div>
  );
}
