export default function HomeLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT SIDEBAR SKELETON: Matches Profile-Related Menu */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 space-y-2 animate-pulse">
          <div className="flex items-center gap-3 px-2 py-2 mb-2">
            <div className="w-10 h-10 rounded-full bg-stone-200 dark:bg-stone-800 shrink-0" />
            <div className="space-y-1.5 flex-1">
              <div className="h-3.5 w-28 rounded bg-stone-200 dark:bg-stone-800" />
              <div className="h-3 w-20 rounded bg-stone-200/70 dark:bg-stone-800/70" />
            </div>
          </div>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-9 w-full rounded-xl bg-stone-200/70 dark:bg-stone-800/70"
            />
          ))}
        </aside>

        {/* CENTER FEED SKELETON: Matches Quick Composer + FeedPostCard */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Quick Composer Box Skeleton */}
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-4 shadow-2xs space-y-3 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-stone-200 dark:bg-stone-800 shrink-0" />
              <div className="flex-1 h-10 rounded-full bg-stone-100 dark:bg-stone-800/80" />
            </div>
            <div className="pt-2.5 border-t border-stone-100 dark:border-stone-800/80 grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-7 rounded-lg bg-stone-100 dark:bg-stone-800/70"
                />
              ))}
            </div>
          </div>

          {/* FeedPostCard Skeletons */}
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-2xs overflow-hidden animate-pulse"
            >
              {/* Card Header */}
              <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-full bg-stone-200 dark:bg-stone-800 shrink-0" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-36 rounded bg-stone-200 dark:bg-stone-800" />
                    <div className="h-3 w-28 rounded bg-stone-100 dark:bg-stone-800/70" />
                  </div>
                </div>
                <div className="w-20 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 shrink-0" />
              </div>

              {/* Card Title + Summary + Tags */}
              <div className="px-5 pb-3 space-y-2">
                <div className="h-5 w-4/5 rounded bg-stone-200 dark:bg-stone-800" />
                <div className="h-3.5 w-full rounded bg-stone-100 dark:bg-stone-800/70" />
                <div className="h-3.5 w-2/3 rounded bg-stone-100 dark:bg-stone-800/70" />
                <div className="flex items-center gap-2.5 pt-1">
                  <div className="h-3 w-12 rounded bg-stone-100 dark:bg-stone-800/70" />
                  <div className="h-3 w-16 rounded bg-stone-100 dark:bg-stone-800/70" />
                </div>
              </div>

              {/* Card Media Preview */}
              {idx !== 2 && (
                <div className="aspect-[16/9] bg-stone-200/75 dark:bg-stone-800/75 border-y border-stone-100 dark:border-stone-800" />
              )}

              {/* Counts Summary Strip */}
              <div className="px-5 py-2.5 flex items-center justify-between border-t border-stone-100 dark:border-stone-800/70">
                <div className="h-3 w-36 rounded bg-stone-100 dark:bg-stone-800/70" />
                <div className="h-3 w-16 rounded bg-stone-100 dark:bg-stone-800/70" />
              </div>

              {/* Action Bar */}
              <div className="px-3 py-2 border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((btn) => (
                  <div
                    key={btn}
                    className="h-7 rounded-lg bg-stone-100 dark:bg-stone-800/70"
                  />
                ))}
              </div>
            </div>
          ))}
        </main>

        {/* RIGHT SIDEBAR SKELETON: Matches Trending Writers List */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 space-y-4 bg-transparent p-2 sm:p-3 animate-pulse">
          <div className="flex items-center justify-between mb-4">
            <div className="h-4 w-32 rounded bg-stone-200/80 dark:bg-stone-800/80" />
            <div className="h-3.5 w-12 rounded bg-stone-200/70 dark:bg-stone-800/70" />
          </div>
          <div className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-stone-200 dark:bg-stone-800 shrink-0 mt-0.5" />
                  <div className="space-y-1.5 flex-1">
                    <div className="h-3.5 w-28 rounded bg-stone-200/80 dark:bg-stone-800/80" />
                    <div className="h-3 w-20 rounded bg-stone-200/60 dark:bg-stone-800/60" />
                    <div className="h-2.5 w-24 rounded bg-stone-200/60 dark:bg-stone-800/60" />
                  </div>
                </div>
                <div className="w-16 h-7 rounded-lg bg-stone-200/80 dark:bg-stone-800/80 shrink-0" />
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
