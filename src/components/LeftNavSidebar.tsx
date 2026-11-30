'use client';

import {
  BarChart3,
  Bell,
  Bookmark,
  CheckCircle2,
  FileEdit,
  Heart,
  LogIn,
  PenLine,
  Settings,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useApp } from '@/components/AppProviders';

function SidebarAvatar({
  name,
  photo,
}: {
  name: string;
  photo?: string;
}) {
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';

  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 bg-[#f0f2f5] dark:bg-[#0d0f14] shrink-0"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-10 h-10 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-semibold inline-flex items-center justify-center shrink-0"
    >
      {initials}
    </span>
  );
}

export default function LeftNavSidebar() {
  const pathname = usePathname();
  const { user, resolveMediaUrl } = useApp();

  const menuItems = user
    ? [
        { label: 'Profile', href: '/profile', icon: User },
        { label: 'Saved Posts', href: '/saved', icon: Bookmark },
        { label: 'Liked Posts', href: '/liked', icon: Heart },
        { label: 'Drafts', href: '/drafts', icon: FileEdit },
        { label: 'Connections', href: '/connections', icon: Users },
        { label: 'Analytics', href: '/analytics', icon: BarChart3 },
        { label: 'Notifications', href: '/notifications', icon: Bell },
        { label: 'Settings', href: '/settings', icon: Settings },
        { label: 'Write Post', href: '/profile?compose=1', icon: PenLine },
      ]
    : [
        { label: 'Sign In', href: '/auth?mode=login', icon: LogIn },
        { label: 'Create Account', href: '/auth?mode=signup', icon: UserPlus },
      ];

  return (
    <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-2 bg-transparent">
      {user && (
        <Link
          href="/profile"
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-stone-200/60 dark:hover:bg-stone-800/70 transition-colors"
        >
          <SidebarAvatar
            name={user.displayName}
            photo={resolveMediaUrl(user.photoUrl)}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 truncate">
                {user.displayName}
              </p>
              {user.emailVerified && (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
              )}
            </div>
            {user.username ? (
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                @{user.username}
              </p>
            ) : (
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                View your profile
              </p>
            )}
          </div>
        </Link>
      )}

      <nav aria-label="Profile shortcuts" className="space-y-0.5">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === pathname ||
            (item.href !== '/' &&
              !item.href.includes('?') &&
              pathname?.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                isActive
                  ? 'bg-stone-200/80 dark:bg-stone-800 text-stone-950 dark:text-stone-50'
                  : 'text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-200/60 dark:hover:bg-stone-800/70'
              }`}
            >
              <Icon className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
