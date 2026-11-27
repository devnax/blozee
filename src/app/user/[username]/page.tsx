import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, UserX } from 'lucide-react';
import PublicUserProfileClient from '@/components/PublicUserProfileClient';
import {
  findUsernameByUserId,
  getAuthorPublicProfile,
  getAuthorPublicProfileByUsername,
  getUserPublicProfileBundle,
  getUserPublicProfileBundleByUsername,
} from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';
import { getUserProfilePath, normalizeUsername } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

interface UserProfilePageProps {
  params: Promise<{ username: string }>;
}

export async function generateMetadata({
  params,
}: UserProfilePageProps): Promise<Metadata> {
  const { username } = await params;
  const raw = decodeURIComponent(username).trim();
  const handle = normalizeUsername(raw);
  if (!handle) {
    return { title: 'Profile Not Found · blozee' };
  }

  const profile = /^\d+$/.test(handle)
    ? await getAuthorPublicProfile(Number(handle), null)
    : await getAuthorPublicProfileByUsername(handle, null);

  if (!profile) {
    return { title: 'Profile Not Found · blozee' };
  }
  return {
    title: `${profile.displayName} (@${profile.username || handle}) · Profile · blozee`,
    description:
      profile.bio ||
      `Read ${profile.postsCount} published essays by ${profile.displayName} on blozee.`,
  };
}

export default async function PublicUserProfilePage({
  params,
}: UserProfilePageProps) {
  const { username } = await params;
  const raw = decodeURIComponent(username).trim();
  const handle = normalizeUsername(raw);
  const viewer = await getAuthUserFromRequest().catch(() => null);

  if (/^\d+$/.test(handle)) {
    const numericId = Number(handle);
    if (Number.isInteger(numericId) && numericId > 0) {
      const resolvedUsername = await findUsernameByUserId(numericId);
      if (resolvedUsername) {
        redirect(getUserProfilePath({ id: numericId, username: resolvedUsername }));
      }
      const fallbackBundle = await getUserPublicProfileBundle(
        numericId,
        viewer?.id ?? null
      );
      if (fallbackBundle) {
        return <PublicUserProfileClient initialBundle={fallbackBundle} />;
      }
    }
  }

  const bundle = handle
    ? await getUserPublicProfileBundleByUsername(handle, viewer?.id ?? null)
    : null;

  if (!bundle) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-20 text-center">
        <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-10 space-y-4">
          <UserX className="w-10 h-10 text-stone-400 mx-auto" />
          <h1 className="text-xl font-semibold text-stone-950 dark:text-stone-50">
            User profile not found
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            This account may have been removed or is currently unavailable.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    );
  }

  return <PublicUserProfileClient initialBundle={bundle} />;
}
