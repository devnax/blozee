import TrendingWritersSidebar from '@/components/TrendingWritersSidebar';

export default function PostSlugLoading() {
  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <div className="hidden lg:block lg:w-64 xl:w-72 shrink-0 order-2 lg:order-1" />

        {/* Center Article + Comments Skeleton */}
        <main className="flex-1 min-w-0 w-full space-y-6 order-1 lg:order-2">
          <article className="rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-6 sm:p-10 space-y-5 animate-pulse">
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

        <TrendingWritersSidebar className="order-3" />
      </div>
    </div>
  );
}
