'use client';

import { BookOpen } from 'lucide-react';
import { useEffect, useState } from 'react';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export default function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-stone-100 dark:bg-stone-900 text-stone-400 dark:text-stone-600 border border-stone-200/80 dark:border-stone-800 ${className}`}
        role="img"
        aria-label={alt}
      >
        <BookOpen className="w-7 h-7 stroke-[1.5]" />
        {fallbackLabel ? (
          <span className="text-xs mt-2 px-4 text-center line-clamp-1 font-medium text-stone-500 dark:text-stone-400">
            {fallbackLabel}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
