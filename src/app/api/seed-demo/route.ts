import { NextRequest, NextResponse } from 'next/server';
import { getCuratedSeedCount, resetDemoAndSeedCuratedAuthors } from '@/db/seedDemo.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const contributorsCount = await getCuratedSeedCount();
    return NextResponse.json({ contributorsCount });
  } catch (error) {
    console.error('GET /api/seed-demo failed:', error);
    return NextResponse.json(
      { error: 'Unable to check contributor seed state.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const result = await resetDemoAndSeedCuratedAuthors();
    return NextResponse.json(result);
  } catch (error) {
    console.error('POST /api/seed-demo failed:', error);
    return NextResponse.json(
      { error: 'Unable to reset and seed contributors.' },
      { status: 500 }
    );
  }
}
