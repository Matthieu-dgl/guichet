"use client";

import { RotateCcw } from "lucide-react";
import { motion } from "motion/react";
import { useEffect } from "react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl px-6 pb-24 pt-40">
      <motion.div
        className="glass-strong rounded-[32px] p-10 text-center"
        initial={{ opacity: 0, y: 30, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
      >
        <p className="font-display text-4xl">Le rideau est tombé un instant</p>
        <p className="mt-4 text-white/60">
          Un service de la billetterie ne répond pas pour le moment. Réessayez dans quelques secondes.
        </p>
        <motion.button
          type="button"
          onClick={() => retry()}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950"
        >
          <RotateCcw className="size-4" /> Réessayer
        </motion.button>
      </motion.div>
    </div>
  );
}
