import { NextRequest, NextResponse } from 'next/server';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { resolveAppBaseUrl } from '@/lib/mailer';
import {
  auditR2AndImages,
  migrateAllImagesToR2,
  reclassifyAllPostCategories,
} from '@/lib/r2Migration';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const audit = await auditR2AndImages();
    return NextResponse.json(audit, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('GET /api/admin/r2-migrate failed:', error);
    return NextResponse.json(
      { error: 'Unable to audit Cloudflare R2 storage and images.' },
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
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'migrate_images' | 'update_categories' | 'both';
    };
    const action = body.action || 'both';
    const appBaseUrl = resolveAppBaseUrl(request);

    const imageMigration =
      action === 'migrate_images' || action === 'both'
        ? await migrateAllImagesToR2({ appBaseUrl, skipIfExists: true })
        : null;

    if (imageMigration && !imageMigration.ok) {
      return NextResponse.json(
        {
          error:
            imageMigration.warning ||
            'Cloudflare R2 storage check failed; image migration aborted.',
          imageMigration,
        },
        { status: 503 }
      );
    }

    const categoryMigration =
      action === 'update_categories' || action === 'both'
        ? await reclassifyAllPostCategories()
        : null;

    const audit = await auditR2AndImages();

    return NextResponse.json({
      ok: true,
      action,
      imageMigration,
      categoryMigration,
      audit,
    });
  } catch (error) {
    console.error('POST /api/admin/r2-migrate failed:', error);
    return NextResponse.json(
      { error: 'Unable to complete R2 image migration.' },
      { status: 500 }
    );
  }
}
