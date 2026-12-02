import { and, desc, eq, sql } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { jobApplications, notifications, posts } from '@/db/schema';
import { getAuthUserFromRequest } from '@/lib/auth';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ postId: string }> }
) {
  try {
    const { postId: rawId } = await params;
    const postId = Number(rawId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return NextResponse.json({ error: 'Invalid post id.' }, { status: 400 });
    }

    const authUser = await getAuthUserFromRequest(request);
    const [post] = await db
      .select({ id: posts.id, authorId: posts.authorId })
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);

    if (!post) {
      return NextResponse.json({ error: 'Job post not found.' }, { status: 404 });
    }

    const [countRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(jobApplications)
      .where(eq(jobApplications.postId, postId));

    const count = Number(countRow?.count ?? 0);

    let hasApplied = false;
    if (authUser) {
      const [existing] = await db
        .select({ id: jobApplications.id })
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.postId, postId),
            eq(jobApplications.email, authUser.email.toLowerCase())
          )
        )
        .limit(1);
      hasApplied = Boolean(existing);
    }

    const isOwnerOrAdmin =
      Boolean(authUser) && (authUser!.id === post.authorId || Boolean(authUser!.isAdmin));

    if (!isOwnerOrAdmin) {
      return NextResponse.json({ count, hasApplied });
    }

    const applications = await db
      .select({
        id: jobApplications.id,
        fullName: jobApplications.fullName,
        email: jobApplications.email,
        portfolioUrl: jobApplications.portfolioUrl,
        resumeUrl: jobApplications.resumeUrl,
        coverNote: jobApplications.coverNote,
        status: jobApplications.status,
        createdAt: jobApplications.createdAt,
      })
      .from(jobApplications)
      .where(eq(jobApplications.postId, postId))
      .orderBy(desc(jobApplications.createdAt));

    return NextResponse.json({ count, hasApplied, applications });
  } catch {
    return NextResponse.json(
      { error: 'Unable to load job applications.' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ postId: string }> }
) {
  try {
    const { postId: rawId } = await params;
    const postId = Number(rawId);
    if (!Number.isInteger(postId) || postId <= 0) {
      return NextResponse.json({ error: 'Invalid post id.' }, { status: 400 });
    }

    const authUser = await getAuthUserFromRequest(request);
    const body = (await request.json().catch(() => ({}))) as {
      fullName?: string;
      email?: string;
      portfolioUrl?: string;
      resumeUrl?: string;
      coverNote?: string;
    };

    const fullName = String(body.fullName || authUser?.displayName || '')
      .trim()
      .slice(0, 120);
    const email = String(body.email || authUser?.email || '')
      .trim()
      .toLowerCase()
      .slice(0, 180);
    const portfolioUrl = String(body.portfolioUrl || '').trim().slice(0, 500);
    const resumeUrl = String(body.resumeUrl || '').trim().slice(0, 500);
    const coverNote = String(body.coverNote || '').trim().slice(0, 2000);

    if (!fullName || fullName.length < 2) {
      return NextResponse.json({ error: 'Full name is required.' }, { status: 400 });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Valid email is required.' }, { status: 400 });
    }

    const [post] = await db
      .select({
        id: posts.id,
        authorId: posts.authorId,
        status: posts.status,
        type: posts.type,
        templateType: posts.templateType,
        title: sql<string>`COALESCE((SELECT pm.meta_value FROM post_metas pm WHERE pm.post_id = ${posts.id} AND pm.meta_key = 'title' LIMIT 1), '')`,
      })
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);

    if (!post || post.status !== 'published') {
      return NextResponse.json({ error: 'Job post not found.' }, { status: 404 });
    }

    if (post.type !== 'job' && post.templateType !== 'jobs') {
      return NextResponse.json(
        { error: 'This post is not accepting job applications.' },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select({ id: jobApplications.id })
      .from(jobApplications)
      .where(
        and(
          eq(jobApplications.postId, postId),
          eq(jobApplications.email, email)
        )
      )
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: 'You have already applied for this role.' },
        { status: 409 }
      );
    }

    const [inserted] = await db
      .insert(jobApplications)
      .values({
        postId,
        applicantId: authUser?.id ?? null,
        fullName,
        email,
        portfolioUrl,
        resumeUrl,
        coverNote,
        status: 'submitted',
      })
      .returning({
        id: jobApplications.id,
        fullName: jobApplications.fullName,
        email: jobApplications.email,
        createdAt: jobApplications.createdAt,
      });

    if (authUser && post.authorId && authUser.id !== post.authorId) {
      await db.insert(notifications).values({
        recipientId: post.authorId,
        actorId: authUser.id,
        postId,
        type: 'comment',
        excerpt: `${fullName} applied for "${post.title || 'your job opening'}".`.slice(
          0,
          180
        ),
      });
    }

    return NextResponse.json({ application: inserted }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to submit application.' },
      { status: 500 }
    );
  }
}
