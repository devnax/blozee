import { NextRequest, NextResponse } from 'next/server';
import { updateUserProfileRecord } from '@/db/queries.ts';
import {
  assertCsrfProtection,
  clearSessionCookie,
  createSessionToken,
  getAuthUserFromRequest,
  serializeAuthUser,
} from '@/lib/auth';
import {
  isValidUsername,
  normalizeImageReference,
  normalizeSkills,
  normalizeUsername,
} from '@/lib/sanitize';
import { deleteManagedMediaByUrl } from '@/lib/r2';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ user: null, token: null });
  }
  const token = createSessionToken(user.id);
  return NextResponse.json({ user, token });
}

function normalizeSafeHttpUrl(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 240);
    }
  } catch {
    return '';
  }
  return '';
}

export async function PATCH(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      username?: string;
      displayName?: string;
      bio?: string;
      skills?: string[];
      photoUrl?: string;
      bannerUrl?: string;
      websiteUrl?: string;
      twitterUrl?: string;
      githubUrl?: string;
      linkedinUrl?: string;
      pushNotificationsEnabled?: boolean;
    };

    if (body.username !== undefined && !isValidUsername(body.username)) {
      return NextResponse.json(
        {
          error:
            'Username must be 3–30 lowercase letters, numbers, underscores, or hyphens (cannot be only numbers).',
        },
        { status: 400 }
      );
    }

    if (body.displayName !== undefined && body.displayName.trim().length < 2) {
      return NextResponse.json(
        { error: 'Display name must be at least 2 characters.' },
        { status: 400 }
      );
    }

    const nextPhotoUrl =
      body.photoUrl !== undefined
        ? normalizeImageReference(body.photoUrl)
        : undefined;
    const nextBannerUrl =
      body.bannerUrl !== undefined
        ? normalizeImageReference(body.bannerUrl)
        : undefined;

    const updated = await updateUserProfileRecord(user.id, {
      username:
        body.username !== undefined ? normalizeUsername(body.username) : undefined,
      displayName: body.displayName,
      bio: body.bio,
      skills: body.skills !== undefined ? normalizeSkills(body.skills) : undefined,
      photoUrl: nextPhotoUrl,
      bannerUrl: nextBannerUrl,
      websiteUrl: normalizeSafeHttpUrl(body.websiteUrl),
      twitterUrl: normalizeSafeHttpUrl(body.twitterUrl),
      githubUrl: normalizeSafeHttpUrl(body.githubUrl),
      linkedinUrl: normalizeSafeHttpUrl(body.linkedinUrl),
      pushNotificationsEnabled: body.pushNotificationsEnabled,
    });

    if (!updated) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    const deletions: Promise<unknown>[] = [];
    if (nextPhotoUrl !== undefined && user.photoUrl && nextPhotoUrl !== user.photoUrl) {
      deletions.push(deleteManagedMediaByUrl(user.photoUrl, user.id).catch(() => false));
    }
    if (nextBannerUrl !== undefined && user.bannerUrl && nextBannerUrl !== user.bannerUrl) {
      deletions.push(deleteManagedMediaByUrl(user.bannerUrl, user.id).catch(() => false));
    }
    if (deletions.length > 0) {
      await Promise.all(deletions);
    }

    return NextResponse.json({ user: serializeAuthUser(updated) });
  } catch (error) {
    if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
      return NextResponse.json(
        { error: 'That username is already taken. Please try another.' },
        { status: 409 }
      );
    }
    if (error instanceof Error && error.message === 'INVALID_USERNAME') {
      return NextResponse.json(
        {
          error:
            'Username must be 3–30 lowercase letters, numbers, underscores, or hyphens (cannot be only numbers).',
        },
        { status: 400 }
      );
    }
    console.error('Profile PATCH route error:', error);
    return NextResponse.json({ error: 'Unable to update profile.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const response = NextResponse.json({ signedOut: true });
  clearSessionCookie(response);
  return response;
}
