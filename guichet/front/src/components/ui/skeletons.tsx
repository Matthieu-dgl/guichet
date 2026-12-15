export function EventGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="glass rounded-[28px] p-3">
          <div className="skeleton aspect-[4/4.4] rounded-[22px]" />
          <div className="space-y-3 px-2 pb-2 pt-4">
            <div className="skeleton h-4 w-2/3 rounded-full" />
            <div className="skeleton h-4 w-1/2 rounded-full" />
            <div className="skeleton h-4 w-1/4 rounded-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function FilterBarSkeleton() {
  return (
    <div className="glass space-y-4 rounded-[28px] p-4" aria-hidden>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="skeleton h-10 w-28 rounded-full" />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton h-8 w-20 rounded-full" />
        ))}
      </div>
    </div>
  );
}

export function FeaturedStackSkeleton() {
  return (
    <div className="relative mx-auto grid h-[500px] w-full max-w-[560px] place-items-center" aria-hidden>
      <div className="glass h-[380px] w-[250px] rotate-[-6deg] rounded-[26px] p-2.5">
        <div className="skeleton h-full rounded-[20px]" />
      </div>
    </div>
  );
}

export function EventDetailSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" aria-hidden>
      <div className="glass rounded-[32px] p-3">
        <div className="skeleton aspect-[4/5] rounded-[26px]" />
      </div>
      <div className="space-y-6">
        <div className="glass space-y-4 rounded-[32px] p-8">
          <div className="skeleton h-6 w-32 rounded-full" />
          <div className="skeleton h-14 w-3/4 rounded-2xl" />
          <div className="skeleton h-4 w-full rounded-full" />
          <div className="skeleton h-4 w-5/6 rounded-full" />
        </div>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="glass skeleton h-22 rounded-[26px]" />
        ))}
      </div>
    </div>
  );
}

export function BookingSkeleton() {
  return (
    <div className="grid gap-8 pt-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]" aria-hidden>
      <div className="glass rounded-[32px] p-3">
        <div className="skeleton aspect-[4/3] rounded-[26px]" />
        <div className="space-y-3 px-3 pb-3 pt-5">
          <div className="skeleton h-4 w-24 rounded-full" />
          <div className="skeleton h-4 w-3/4 rounded-full" />
          <div className="skeleton h-4 w-2/3 rounded-full" />
        </div>
      </div>
      <div className="space-y-6">
        <div className="skeleton h-14 w-56 rounded-2xl" />
        <div className="glass skeleton h-64 rounded-[28px]" />
        <div className="glass skeleton h-52 rounded-[28px]" />
      </div>
    </div>
  );
}

export function TicketSkeleton() {
  return (
    <div className="glass space-y-5 rounded-[32px] p-8" aria-hidden>
      <div className="skeleton h-4 w-32 rounded-full" />
      <div className="skeleton h-12 w-2/3 rounded-2xl" />
      <div className="skeleton h-4 w-1/2 rounded-full" />
      <div className="skeleton h-4 w-2/5 rounded-full" />
      <div className="skeleton h-24 w-full rounded-2xl" />
    </div>
  );
}
