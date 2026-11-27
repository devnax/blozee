import { NextRequest, NextResponse } from 'next/server';
import { getAuthorAnalyticsSummary } from '@/db/queries.ts';
import { getAuthUserFromRequest } from '@/lib/auth';

export async function GET(request: NextRequest) {
  const authUser = await getAuthUserFromRequest(request);
  if (!authUser) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  const rawDays = Number(request.nextUrl.searchParams.get('days') || '14');
  const days = rawDays === 7 || rawDays === 30 ? rawDays : 14;

  try {
    const summary = await getAuthorAnalyticsSummary(authUser.id, days);
    return NextResponse.json({ summary });
  } catch (error) {
    console.error('GET /api/analytics failed:', error);
    return NextResponse.json(
      { error: 'Unable to load analytics data.' },
      { status: 500 }
    );
  }
}
