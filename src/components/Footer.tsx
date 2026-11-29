'use client';

import Link from 'next/link';
import { useApp } from '@/components/AppProviders';
import { GENERATED_ASSETS } from '@/lib/constants';

export default function Footer() {
  const { resolveMediaUrl } = useApp();

  return (
    <footer className="border-t border-stone-200 dark:border-stone-800/80 bg-white dark:bg-[#161922] mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-stone-500 dark:text-stone-400">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            aria-label="Home"
            className="group flex items-center whitespace-nowrap shrink-0"
          >
            <img
              src={resolveMediaUrl(GENERATED_ASSETS.socialLogo)}
              alt="Logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover shrink-0 transition-transform duration-150 group-hover:scale-[1.04]"
            />
          </Link>
          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">
            ·
          </span>
          <span>Independent Editorial Publishing</span>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <Link
            href="/"
            className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
          >
            Discover
          </Link>
          <Link
            href="/?tab=following"
            className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
          >
            Following
          </Link>
          <Link
            href="/?tab=latest"
            className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
          >
            Latest
          </Link>
          <Link
            href="/profile?compose=1"
            className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
          >
            Submit
          </Link>
          <Link
            href="/analytics"
            className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
          >
            Analytics
          </Link>
          <Link
            href="/notifications"
            className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
          >
            Activity
          </Link>
        </div>
      </div>
    </footer>
  );
}
