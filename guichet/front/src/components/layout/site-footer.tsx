import { Ticket } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="px-4 pb-8">
      <div className="glass mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 rounded-3xl px-6 py-5 text-sm text-white/55 sm:flex-row">
        <p className="flex items-center gap-2">
          <Ticket className="size-4" /> Guichet — billetterie de concerts, théâtre et spectacles
        </p>
        <p>Services catalogue et réservation · données de démonstration</p>
      </div>
    </footer>
  );
}
