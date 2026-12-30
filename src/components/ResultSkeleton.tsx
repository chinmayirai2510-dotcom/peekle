export function ResultSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading product details">
      {/* Verdict placeholder */}
      <div className="rounded-[20px] bg-[#F4EEE4] p-6 space-y-3">
        <div className="flex items-start gap-4">
          <div className="lc-skeleton h-12 w-12 rounded-2xl shrink-0" />
          <div className="flex-1 space-y-2.5 pt-1">
            <div className="lc-skeleton h-3 w-32 rounded-md" />
            <div className="lc-skeleton h-6 w-3/4 rounded-md" />
            <div className="lc-skeleton h-3.5 w-full rounded-md" />
          </div>
        </div>
      </div>

      {/* Product row placeholder */}
      <div className="flex items-center gap-4 pb-6 border-b border-lc-line">
        <div className="lc-skeleton h-20 w-20 sm:h-24 sm:w-24 rounded-2xl shrink-0" />
        <div className="flex-1 space-y-2.5">
          <div className="lc-skeleton h-5 w-2/3 rounded-md" />
          <div className="lc-skeleton h-3.5 w-1/2 rounded-md" />
          <div className="lc-skeleton h-3 w-36 rounded-md" />
        </div>
      </div>

      {/* Ingredients table placeholder */}
      <div className="space-y-3">
        <div className="lc-skeleton h-4 w-28 rounded-md" />
        <div className="rounded-2xl border border-lc-line overflow-hidden divide-y divide-lc-line">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="px-4 py-3 flex items-center gap-4">
              <div className="lc-skeleton h-3.5 w-6 rounded shrink-0" />
              <div className="lc-skeleton h-3.5 flex-1 rounded" />
              <div className="lc-skeleton h-3.5 w-16 rounded shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
