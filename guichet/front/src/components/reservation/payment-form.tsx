"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Appearance, type Stripe } from "@stripe/stripe-js";
import { Clock, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

/** Stripe.js n'est chargé qu'une fois par clé, et seulement sur la page de paiement. */
const stripes = new Map<string, Promise<Stripe | null>>();
function getStripe(publishableKey: string) {
  if (!stripes.has(publishableKey)) {
    stripes.set(publishableKey, loadStripe(publishableKey));
  }
  return stripes.get(publishableKey)!;
}

/** Le formulaire Stripe aux couleurs du site (fond nuit, accents violets). */
const APPEARANCE: Appearance = {
  theme: "night",
  variables: {
    colorPrimary: "#c4b5fd",
    colorBackground: "#151838",
    colorText: "#eef0ff",
    colorTextSecondary: "#a7abc8",
    colorDanger: "#fda4af",
    borderRadius: "14px",
    spacingUnit: "4px",
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  },
  rules: {
    ".Input": { border: "1px solid rgba(255,255,255,0.14)", boxShadow: "none" },
    ".Input:focus": { border: "1px solid rgba(196,181,253,0.7)", boxShadow: "0 0 0 3px rgba(167,139,250,0.25)" },
    ".Tab": { border: "1px solid rgba(255,255,255,0.14)" },
  },
};

type Props = {
  publishableKey: string;
  clientSecret: string;
  reference: string;
  amountLabel: string;
  expiresAt: string | null;
  /** Retour de Stripe sans paiement abouti (refus, 3-D Secure abandonné...) */
  failed: boolean;
};

export function PaymentForm(props: Props) {
  return (
    <Elements
      stripe={getStripe(props.publishableKey)}
      options={{ clientSecret: props.clientSecret, appearance: APPEARANCE, locale: "fr" }}
    >
      <CheckoutForm {...props} />
    </Elements>
  );
}

function CheckoutForm({ reference, amountLabel, expiresAt, failed }: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(
    failed ? "Le paiement n'a pas abouti. Vous pouvez réessayer, avec la même carte ou une autre." : null,
  );
  const remaining = useCountdown(expiresAt);
  const expired = remaining !== null && remaining <= 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements || expired) {
      return;
    }
    setPending(true);
    setMessage(null);
    // Stripe redirige vers return_url après le paiement (et après 3-D Secure si la banque le demande)
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/reservations/${reference}/paiement/retour` },
    });
    // On n'arrive ici qu'en cas d'erreur
    setMessage(
      error.type === "card_error" || error.type === "validation_error"
        ? (error.message ?? "Paiement refusé.")
        : "Le paiement n'a pas pu aboutir. Réessayez dans quelques instants.",
    );
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="glass rounded-[28px] p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-3xl tracking-tight">Paiement</h2>
          {remaining !== null && (
            <p
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 tabular-nums ${
                remaining < 120
                  ? "bg-rose-500/15 text-rose-100 ring-rose-400/30"
                  : "bg-white/8 text-white/70 ring-white/15"
              }`}
            >
              <Clock className="size-3.5" />
              {expired ? "Délai dépassé" : `Places bloquées encore ${formatRemaining(remaining)}`}
            </p>
          )}
        </div>
        <div className={ready ? "" : "min-h-56"}>
          <PaymentElement onReady={() => setReady(true)} options={{ layout: "tabs" }} />
          {!ready && (
            <div className="grid min-h-56 place-items-center text-white/50">
              <Loader2 className="size-6 animate-spin" />
            </div>
          )}
        </div>
      </div>

      {message && (
        <p role="alert" className="rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-100 ring-1 ring-rose-400/30">
          {message}
        </p>
      )}

      {expired ? (
        <div className="glass rounded-[28px] p-5 text-sm text-white/70">
          Le délai de paiement est dépassé : les places vont être libérées.{" "}
          <Link href={`/reservations/${reference}`} className="font-semibold text-white underline">
            Voir la réservation
          </Link>
        </div>
      ) : (
        <div className="glass-strong flex flex-col gap-4 rounded-[28px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <p className="flex items-center gap-2 text-xs text-white/50">
            <Lock className="size-3.5 shrink-0" /> Paiement sécurisé par Stripe : vos coordonnées bancaires ne
            passent pas par Guichet.
          </p>
          <button
            type="submit"
            disabled={!stripe || !ready || pending}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-6 py-3 text-sm font-semibold text-night-950 shadow-[0_12px_40px_-12px_rgba(196,181,253,0.8)] transition-transform hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100"
          >
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
            {pending ? "Paiement en cours…" : `Payer ${amountLabel}`}
          </button>
        </div>
      )}
    </form>
  );
}

/** Secondes restantes avant expiresAt, mises à jour chaque seconde (null sans échéance). */
function useCountdown(expiresAt: string | null) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!expiresAt) {
      return;
    }
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  if (!expiresAt || now === null) {
    return null;
  }
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
}

function formatRemaining(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
