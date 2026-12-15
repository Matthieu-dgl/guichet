"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** reducedMotion="user" : les transformations sont coupées si l'OS demande moins d'animations. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 220, damping: 26 }}>
      {children}
    </MotionConfig>
  );
}
