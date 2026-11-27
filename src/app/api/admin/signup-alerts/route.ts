import { NextRequest, NextResponse } from 'next/server';
import {
  getAdminSettings,
  listSignupAlertLogs,
  updateAdminSettings,
} from '@/db/queries.ts';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import { getEmailDeliveryStatus, sendSignupAlertTestEmail } from '@/lib/mailer';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!user.isAdmin) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  try {
    const [settings, logs] = await Promise.all([
      getAdminSettings(),
      listSignupAlertLogs(25),
    ]);

    return NextResponse.json({
      settings,
      logs,
      deliveryConfig: getEmailDeliveryStatus(),
    });
  } catch (error) {
    console.error('GET /api/admin/signup-alerts failed:', error);
    return NextResponse.json(
      { error: 'Unable to load signup email alert settings.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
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
    const body = (await request.json()) as {
      signupEmailAlertEnabled?: unknown;
      signupAlertRecipient?: unknown;
    };

    const nextEnabled =
      typeof body.signupEmailAlertEnabled === 'boolean'
        ? body.signupEmailAlertEnabled
        : undefined;

    let nextRecipient: string | undefined;
    if (body.signupAlertRecipient !== undefined) {
      if (typeof body.signupAlertRecipient !== 'string') {
        return NextResponse.json({ error: 'Invalid recipient email.' }, { status: 400 });
      }
      const trimmed = body.signupAlertRecipient.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.length > 160) {
        return NextResponse.json(
          { error: 'Please enter a valid recipient email address.' },
          { status: 400 }
        );
      }
      nextRecipient = trimmed;
    }

    const settings = await updateAdminSettings({
      signupEmailAlertEnabled: nextEnabled,
      signupAlertRecipient: nextRecipient,
    });

    return NextResponse.json({ settings });
  } catch (error) {
    console.error('PATCH /api/admin/signup-alerts failed:', error);
    return NextResponse.json(
      { error: 'Unable to save signup email alert settings.' },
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
    const settings = await getAdminSettings();
    const result = await sendSignupAlertTestEmail({
      adminUserId: user.id,
      adminDisplayName: user.displayName,
      adminEmail: user.email,
      recipientEmail: settings.signupAlertRecipient,
    });

    return NextResponse.json({
      result,
      recipientEmail: settings.signupAlertRecipient,
    });
  } catch (error) {
    console.error('POST /api/admin/signup-alerts failed:', error);
    return NextResponse.json(
      { error: 'Unable to dispatch test email.' },
      { status: 500 }
    );
  }
}
