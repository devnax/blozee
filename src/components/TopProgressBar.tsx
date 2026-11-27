'use client';

import NProgress from 'nprogress';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

NProgress.configure({
  showSpinner: false,
  trickleSpeed: 120,
  minimum: 0.14,
});

export default function TopProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentRouteKey = `${pathname}?${searchParams.toString()}`;

  useEffect(() => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    NProgress.done();
  }, [currentRouteKey]);

  useEffect(() => {
    const beginProgress = () => {
      NProgress.start();
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
      }
      safetyTimerRef.current = setTimeout(() => {
        NProgress.done();
      }, 10000);
    };

    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a');
      if (!anchor) return;
      if (anchor.hasAttribute('download')) return;
      if (anchor.target && anchor.target !== '_self') return;

      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;

        const samePathAndQuery =
          nextUrl.pathname === window.location.pathname &&
          nextUrl.search === window.location.search;

        if (samePathAndQuery) {
          return;
        }

        beginProgress();
      } catch {
        // Ignore malformed URLs
      }
    };

    const handlePopState = () => {
      beginProgress();
    };

    const originalPushState = window.history.pushState.bind(window.history);
    window.history.pushState = function patchedPushState(
      data: unknown,
      unused: string,
      url?: string | URL | null
    ) {
      if (url) {
        try {
          const nextUrl = new URL(String(url), window.location.href);
          if (
            nextUrl.origin === window.location.origin &&
            (nextUrl.pathname !== window.location.pathname ||
              nextUrl.search !== window.location.search)
          ) {
            beginProgress();
          }
        } catch {
          // Ignore malformed URLs
        }
      }
      return originalPushState(data, unused, url);
    };

    document.addEventListener('click', handleClick);
    window.addEventListener('popstate', handlePopState);

    return () => {
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
      }
      document.removeEventListener('click', handleClick);
      window.removeEventListener('popstate', handlePopState);
      window.history.pushState = originalPushState;
      NProgress.done();
    };
  }, []);

  return null;
}
