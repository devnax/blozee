export default function PostSlugLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* Left Author Profile Card Skeleton */}
        <aside className="w-full lg:w-64 xl:w-72 shrink-0 space-y-5 order-2 lg:order-1 animate-pulse">
          <div className="rounded-xl bg-transparent overflow-hidden">
            <div className="h-24 w-full rounded-xl bg-stone-200/70 dark:bg-stone-800/70" />
            <div className="px-5 pt-0 pb-5 space-y-3">
              <div className="-mt-10 flex items-end justify-between gap-3">
                <div className="w-20 h-20 rounded-full bg-stone-300 dark:bg-stone-700 border-4 border-[#f0f2f5] dark:border-[#0d0f14]" />
                <div className="w-20 h-7 rounded-lg bg-stone-200/80 dark:bg-stone-800/80" />
              </div>
              <div className="h-5 w-36 rounded bg-stone-200/80 dark:bg-stone-800/80" />
              <div className="h-3 w-24 rounded bg-stone-200/70 dark:bg-stone-800/70" />
              <div className="h-3.5 w-full rounded bg-stone-200/70 dark:bg-stone-800/70" />
              <div className="h-3.5 w-4/5 rounded bg-stone-200/70 dark:bg-stone-800/70" />
              <div className="pt-3 border-t border-stone-200/70 dark:border-stone-800 grid grid-cols-3 gap-2">
                <div className="h-10 rounded-lg bg-stone-200/60 dark:bg-stone-800/60" />
                <div className="h-10 rounded-lg bg-stone-200/60 dark:bg-stone-800/60" />
                <div className="h-10 rounded-lg bg-stone-200/60 dark:bg-stone-800/60" />
              </div>
            </div>
          </div>

          <div className="p-2 sm:p-3 space-y-3">
            <div className="h-4 w-32 rounded bg-stone-200/80 dark:bg-stone-800/80" />
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5 py-2">
                <div className="h-4 w-full rounded bg-stone-200/70 dark:bg-stone-800/70" />
                <div className="h-3 w-2/3 rounded bg-stone-200/60 dark:bg-stone-800/60" />
              </div>
            ))}
          </div>
        </aside>

        {/* Center Article + Comments Skeleton */}
        <main className="flex-1 min-w-0 w-full space-y-6 order-1 lg:order-2">
          <article className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-6 sm:p-10 space-y-5 animate-pulse">
            <div className="pb-5 border-b border-stone-200/80 dark:border-stone-800">
              <div className="h-3.5 w-52 rounded bg-stone-200/80 dark:bg-stone-800/80" />
            </div>
            <div className="aspect-[16/9] rounded-xl bg-stone-200 dark:bg-stone-800" />
            <div className="space-y-3 pt-2">
              <div className="h-4 w-full rounded bg-stone-200 dark:bg-stone-800" />
              <div className="h-4 w-11/12 rounded bg-stone-200 dark:bg-stone-800" />
              <div className="h-4 w-4/5 rounded bg-stone-200 dark:bg-stone-800" />
            </div>
          </article>
        </main>

        {/* Right Related Posts Skeleton */}
        <aside className="w-full lg:w-64 xl:w-72 shrink-0 order-3 bg-transparent p-2 sm:p-3 space-y-3 animate-pulse">
          <div className="h-4 w-28 rounded bg-stone-200/80 dark:bg-stone-800/80 mb-4" />
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-1.5 py-2">
              <div className="h-4 w-full rounded bg-stone-200/70 dark:bg-stone-800/70" />
              <div className="h-3 w-3/4 rounded bg-stone-200/60 dark:bg-stone-800/60" />
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
