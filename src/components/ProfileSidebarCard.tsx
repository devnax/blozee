'use client';

import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useApp } from '@/components/AppProviders';
import SafeImage from '@/components/SafeImage';
import { GENERATED_ASSETS } from '@/lib/constants';

interface ProfileStatItem {
  label: string;
  value: number;
  href?: string;
  onClick?: () => void;
}

interface ProfileSocialItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface ProfileSidebarCardProps {
  displayName: string;
  username?: string;
  subtitle?: string;
  photoUrl?: string;
  bannerUrl?: string;
  emailVerified?: boolean;
  followsYou?: boolean;
  bio?: string;
  skills?: string[];
  stats: ProfileStatItem[];
  socialItems?: ProfileSocialItem[];
  actionSlot?: ReactNode;
  metaSlot?: ReactNode;
  footerSlot?: ReactNode;
  profileHref?: string;
}

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return (name || 'U').slice(0, 2).toUpperCase();
}

export default function ProfileSidebarCard({
  displayName,
  username,
  subtitle,
  photoUrl,
  bannerUrl,
  emailVerified,
  followsYou,
  bio,
  skills,
  stats,
  socialItems,
  actionSlot,
  metaSlot,
  footerSlot,
  profileHref,
}: ProfileSidebarCardProps) {
  const { resolveMediaUrl } = useApp();
  const initials = getInitials(displayName);
  const resolvedPhoto = photoUrl ? resolveMediaUrl(photoUrl) : '';
  const resolvedBanner =
    bannerUrl || resolveMediaUrl(GENERATED_ASSETS.defaultBanner);

  const avatarNode = resolvedPhoto ? (
    <img
      src={resolvedPhoto}
      alt={displayName}
      referrerPolicy="no-referrer"
      className="w-20 h-20 rounded-full object-cover border-4 border-white dark:border-[#161922] shadow-sm bg-white dark:bg-[#161922]"
    />
  ) : (
    <span className="w-20 h-20 rounded-full border-4 border-white dark:border-[#161922] bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xl font-semibold inline-flex items-center justify-center shadow-sm">
      {initials}
    </span>
  );

  return (
    <div className="sm:rounded-2xl bg-white dark:bg-[#161922] border-y sm:border border-stone-200/80 dark:border-stone-800 overflow-hidden shadow-2xs">
      <div className="relative h-28 w-full bg-stone-200/40 dark:bg-stone-800/40 overflow-hidden">
        <SafeImage
          src={resolvedBanner}
          alt={`${displayName} banner`}
          fallbackLabel={displayName}
          className="w-full h-full object-cover"
        />
      </div>

      <div
        className={`px-4 sm:px-5 ${
          footerSlot || (socialItems && socialItems.length > 0) ? 'pb-4' : 'pb-5'
        }`}
      >
        <div className="-mt-10 mb-3 flex items-end justify-between gap-2 relative z-10">
          {profileHref ? (
            <Link href={profileHref} className="shrink-0">
              {avatarNode}
            </Link>
          ) : (
            <div className="shrink-0">{avatarNode}</div>
          )}
          {actionSlot && <div className="shrink-0">{actionSlot}</div>}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {profileHref ? (
            <Link
              href={profileHref}
              className="text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors truncate"
            >
              {displayName}
            </Link>
          ) : (
            <h1 className="text-lg font-semibold text-stone-950 dark:text-stone-50 truncate">
              {displayName}
            </h1>
          )}
          {emailVerified && (
            <span
              title="Verified author"
              className="inline-flex items-center text-[#9a3412] dark:text-[#ea8c55] shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
            </span>
          )}
        </div>

        {(username || subtitle || followsYou) && (
          <div className="mt-0.5 flex items-center gap-2 flex-wrap text-xs text-stone-500 dark:text-stone-400">
            {username && <span className="truncate">@{username}</span>}
            {subtitle && (
              <span className="truncate">
                {username ? '· ' : ''}
                {subtitle}
              </span>
            )}
            {followsYou && (
              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                Follows you
              </span>
            )}
          </div>
        )}

        {stats.length > 0 && (
          <div className="mt-3 flex items-center flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-stone-500 dark:text-stone-400">
            {stats.map((stat, idx) => {
              const content = (
                <>
                  <strong className="font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                    {stat.value.toLocaleString()}
                  </strong>{' '}
                  {stat.label}
                </>
              );
              return (
                <span key={stat.label} className="inline-flex items-center gap-2.5 whitespace-nowrap">
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                      ·
                    </span>
                  )}
                  {stat.href ? (
                    <Link
                      href={stat.href}
                      className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
                    >
                      {content}
                    </Link>
                  ) : stat.onClick ? (
                    <button
                      type="button"
                      onClick={stat.onClick}
                      className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
                    >
                      {content}
                    </button>
                  ) : (
                    <span>{content}</span>
                  )}
                </span>
              );
            })}
          </div>
        )}

        {metaSlot}

        {bio && (
          <p className="mt-3 text-[13px] text-stone-600 dark:text-stone-300 leading-relaxed">
            {bio}
          </p>
        )}

        {skills && skills.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {skills.slice(0, 6).map((skill) => (
              <span
                key={skill}
                className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-stone-200 dark:border-stone-700/80 text-stone-700 dark:text-stone-300 bg-stone-50/60 dark:bg-stone-900/40"
              >
                {skill}
              </span>
            ))}
          </div>
        )}

      </div>

      {footerSlot}

      {socialItems && socialItems.length > 0 && (
        <div className="px-4 sm:px-5 pt-3.5 pb-4 border-t border-stone-200/80 dark:border-stone-800 flex items-center gap-2 flex-wrap">
          {socialItems.map(({ label, href, icon: Icon }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label}
              title={label}
              className="w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-[#9a3412] dark:hover:border-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55] inline-flex items-center justify-center transition-colors"
            >
              <Icon className="w-3.5 h-3.5" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
