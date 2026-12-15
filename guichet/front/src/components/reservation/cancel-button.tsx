"use client";

import { Loader2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useActionState, useState } from "react";

import { cancelBooking, type FormState } from "@/app/reservations/actions";

/** Annulation en deux temps : un clic de trop ne doit pas rendre des places. */
export function CancelButton({ reference, refundable }: { reference: string; refundable: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    () => cancelBooking(reference),
    {},
  );

  return (
    <div>
      <AnimatePresence mode="wait" initial={false}>
        {confirming ? (
          <motion.form
            key="confirm"
            action={formAction}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex flex-col gap-3 rounded-2xl bg-rose-500/10 p-4 ring-1 ring-rose-400/25 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-sm text-rose-50">
              {refundable ? "Annuler, libérer les places et être remboursé ?" : "Annuler la réservation et libérer les places ?"}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={pending}
                className="rounded-full px-4 py-2 text-sm text-white/75 ring-1 ring-white/15 hover:bg-white/8"
              >
                Garder
              </button>
              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center gap-2 rounded-full bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-400 disabled:opacity-60"
              >
                {pending && <Loader2 className="size-4 animate-spin" />}
                Oui, annuler
              </button>
            </div>
          </motion.form>
        ) : (
          <motion.button
            key="ask"
            type="button"
            onClick={() => setConfirming(true)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/70 ring-1 ring-white/15 transition-colors hover:bg-rose-500/10 hover:text-rose-100 hover:ring-rose-400/30"
          >
            <X className="size-4" /> Annuler la réservation
          </motion.button>
        )}
      </AnimatePresence>
      {state.message && (
        <p role="alert" className="mt-3 text-sm text-rose-200">
          {state.message}
        </p>
      )}
    </div>
  );
}
