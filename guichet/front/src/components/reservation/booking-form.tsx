"use client";

import { Loader2, Minus, Plus, Ticket } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useActionState, useState, type ReactNode } from "react";

import { bookSeats, type BookingState } from "@/app/reservations/actions";
import { formatPrice } from "@/lib/format";

export type BookingTier = { label: string; priceCents: number };

type Props = {
  performanceId: string;
  tiers: BookingTier[];
  currency: string;
  /** Places encore libres ; null si le service ne l'a pas dit (la réservation vérifiera). */
  remaining: number | null;
  maxSeats: number;
};

/** Choix des places par tarif, coordonnées, total : tout est revérifié côté serveur. */
export function BookingForm({ performanceId, tiers, currency, remaining, maxSeats }: Props) {
  const [state, formAction, pending] = useActionState<BookingState, FormData>(
    bookSeats.bind(null, performanceId),
    {},
  );
  const [quantities, setQuantities] = useState<number[]>(() => tiers.map((_, i) => (tiers.length === 1 && i === 0 ? 1 : 0)));
  // Champs contrôlés : React réinitialise un formulaire après son action, on garde la saisie en cas d'erreur
  const [customer, setCustomer] = useState({ firstName: "", lastName: "", email: "" });

  const seats = quantities.reduce((sum, q) => sum + q, 0);
  const total = quantities.reduce((sum, q, i) => sum + q * tiers[i].priceCents, 0);
  const limit = Math.min(maxSeats, remaining ?? maxSeats);

  function change(index: number, delta: number) {
    setQuantities((current) => current.map((q, i) => (i === index ? Math.max(0, q + delta) : q)));
  }

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <fieldset className="glass rounded-[28px] p-5 sm:p-6">
        <legend className="sr-only">Places</legend>
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-3xl tracking-tight">Vos places</h2>
          <p className="text-xs text-white/50">
            {maxSeats} places au plus
            {remaining !== null && remaining <= 50 && ` · plus que ${remaining} disponible${remaining > 1 ? "s" : ""}`}
          </p>
        </div>
        <ul className="mt-5 space-y-2.5">
          {tiers.map((tier, index) => {
            const quantity = quantities[index];
            return (
              <li
                key={tier.label}
                className={`flex items-center gap-4 rounded-2xl px-4 py-3 ring-1 transition-colors ${
                  quantity > 0 ? "bg-violet-400/12 ring-violet-300/35" : "bg-white/5 ring-white/10"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{tier.label}</p>
                  <p className="text-sm tabular-nums text-white/55">{formatPrice(tier.priceCents, currency)}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <StepButton label={`Retirer une place ${tier.label}`} disabled={quantity === 0} onClick={() => change(index, -1)}>
                    <Minus className="size-4" />
                  </StepButton>
                  <span className="relative grid w-8 place-items-center overflow-hidden text-lg font-semibold tabular-nums" aria-live="polite">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={quantity}
                        initial={{ y: 14, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -14, opacity: 0 }}
                        transition={{ type: "spring", stiffness: 420, damping: 30 }}
                      >
                        {quantity}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                  <StepButton label={`Ajouter une place ${tier.label}`} disabled={seats >= limit} onClick={() => change(index, 1)}>
                    <Plus className="size-4" />
                  </StepButton>
                </div>
                {quantity > 0 && (
                  <>
                    <input type="hidden" name="tier" value={tier.label} />
                    <input type="hidden" name="quantity" value={quantity} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <FieldError message={state.fieldErrors?.items} />
      </fieldset>

      <fieldset className="glass rounded-[28px] p-5 sm:p-6">
        <legend className="sr-only">Coordonnées</legend>
        <h2 className="font-display text-3xl tracking-tight">Vos coordonnées</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <TextField
            label="Prénom"
            name="firstName"
            autoComplete="given-name"
            value={customer.firstName}
            onChange={(firstName) => setCustomer((c) => ({ ...c, firstName }))}
            error={state.fieldErrors?.firstName}
          />
          <TextField
            label="Nom"
            name="lastName"
            autoComplete="family-name"
            value={customer.lastName}
            onChange={(lastName) => setCustomer((c) => ({ ...c, lastName }))}
            error={state.fieldErrors?.lastName}
          />
          <div className="sm:col-span-2">
            <TextField
              label="Adresse e-mail"
              name="email"
              type="email"
              autoComplete="email"
              value={customer.email}
              onChange={(email) => setCustomer((c) => ({ ...c, email }))}
              error={state.fieldErrors?.email}
              hint="Avec la référence de réservation, elle permet de retrouver ou d'annuler vos places."
            />
          </div>
        </div>
      </fieldset>

      <AnimatePresence>
        {state.message && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-100 ring-1 ring-rose-400/30"
          >
            {state.message}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="glass-strong flex flex-col gap-4 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-sm text-white/55">
            {seats === 0 ? "Aucune place choisie" : `${seats} place${seats > 1 ? "s" : ""}`}
          </p>
          <p className="text-3xl font-semibold tabular-nums">{formatPrice(total, currency)}</p>
          <p className="mt-1 text-xs text-white/45">
            {total > 0
              ? "Paiement par carte à l'étape suivante : vos places sont bloquées 15 minutes."
              : "Places gratuites : la réservation est confirmée tout de suite."}
          </p>
        </div>
        <motion.button
          type="submit"
          disabled={pending || seats === 0}
          whileHover={pending || seats === 0 ? undefined : { scale: 1.03 }}
          whileTap={pending || seats === 0 ? undefined : { scale: 0.97 }}
          className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-6 py-3 text-sm font-semibold text-night-950 shadow-[0_12px_40px_-12px_rgba(196,181,253,0.8)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Ticket className="size-4" />}
          {pending ? "Réservation en cours…" : total > 0 ? "Continuer vers le paiement" : "Confirmer la réservation"}
        </motion.button>
      </div>
    </form>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-full bg-white/8 ring-1 ring-white/15 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-white/8"
    >
      {children}
    </button>
  );
}

export function TextField({
  label,
  name,
  value,
  onChange,
  error,
  hint,
  type = "text",
  autoComplete,
  placeholder,
  maxLength = 80,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  type?: "text" | "email";
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
}) {
  const id = `field-${name}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-white/70">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={type === "email" ? 254 : maxLength}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        className="w-full rounded-2xl bg-white/6 px-4 py-3 text-white outline-none ring-1 ring-white/12 transition placeholder:text-white/35 focus:bg-white/9 focus:ring-violet-300/60 aria-invalid:ring-rose-400/60"
      />
      {(error || hint) && (
        <p id={`${id}-help`} className={`mt-1.5 text-xs ${error ? "text-rose-200" : "text-white/45"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-3 text-sm text-rose-200">{message}</p> : null;
}
