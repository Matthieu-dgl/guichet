import Link from "next/link";

import { Reveal } from "@/components/motion/reveal";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-6 pb-24 pt-40">
      <Reveal>
        <div className="glass-strong rounded-[32px] p-10 text-center">
          <p className="font-display text-7xl text-gradient">404</p>
          <p className="mt-4 font-display text-3xl">Cette page a quitté la scène</p>
          <p className="mt-3 text-white/60">L&apos;événement n&apos;existe pas ou n&apos;est plus à l&apos;affiche.</p>
          <Link
            href="/"
            className="mt-8 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-night-950"
          >
            Retour à la programmation
          </Link>
        </div>
      </Reveal>
    </div>
  );
}
