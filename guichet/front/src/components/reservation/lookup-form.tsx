"use client";

import { Loader2, Search } from "lucide-react";
import { useActionState, useState } from "react";

import { findReservation, type FormState } from "@/app/reservations/actions";

import { TextField } from "./booking-form";

/** Retrouver une réservation avec sa référence et l'e-mail utilisé pour la faire. */
export function LookupForm({ reference = "", intro }: { reference?: string; intro?: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(findReservation, {});
  const [values, setValues] = useState({ reference, email: "" });

  return (
    <form action={formAction} className="glass rounded-[28px] p-5 sm:p-6" noValidate>
      <h2 className="font-display text-3xl tracking-tight">Retrouver une réservation</h2>
      <p className="mt-2 text-sm text-white/55">
        {intro ?? "La référence figure sur la confirmation de réservation (par exemple K7QM-3XPA)."}
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <TextField
          label="Référence"
          name="reference"
          value={values.reference}
          onChange={(value) => setValues((v) => ({ ...v, reference: value }))}
          placeholder="K7QM-3XPA"
          autoComplete="off"
          maxLength={20}
        />
        <TextField
          label="Adresse e-mail"
          name="email"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(value) => setValues((v) => ({ ...v, email: value }))}
        />
      </div>
      {state.message && (
        <p role="alert" className="mt-4 rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-100 ring-1 ring-rose-400/30">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950 transition-transform hover:scale-[1.03] disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
        Rechercher
      </button>
    </form>
  );
}
