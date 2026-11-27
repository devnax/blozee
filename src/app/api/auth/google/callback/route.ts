import { NextRequest, NextResponse } from 'next/server';
import { upsertGoogleUserWithStatus } from '@/db/queries.ts';
import {
  createMfaChallengeToken,
  createSessionToken,
  isAdminEmail,
  setSessionCookie,
} from '@/lib/auth';
import { notifyAdminOfNewUserSignup } from '@/lib/mailer';

function getAppBaseUrl(request: NextRequest): string {
  if (process.env.APP_URL && process.env.APP_URL.startsWith('http')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = request.headers.get('x-forwarded-proto') || 'https';
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  return `${proto}://${host}`;
}

function renderPopupHtml(payload: Record<string, unknown>, message: string): NextResponse {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeText = message.replace(/[<>&"']/g, '');
  const html = `<!doctype html>
<html>
  <body style="font-family: system-ui, sans-serif; padding: 32px; text-align: center;">
    <p>${safeText}</p>
    <script>
      (function() {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, '*');
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const expectedState = request.cookies.get('monograph_oauth_state')?.value;

  if (!code || !state || !expectedState || state !== expectedState) {
    return renderPopupHtml(
      { type: 'OAUTH_AUTH_ERROR', error: 'Invalid or expired OAuth state.' },
      'Authentication failed. You may close this window.'
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return renderPopupHtml(
      { type: 'OAUTH_AUTH_ERROR', error: 'Google OAuth credentials are missing.' },
      'OAuth is not configured on the server.'
    );
  }

  try {
    const redirectUri = `${getAppBaseUrl(request)}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return renderPopupHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'Failed to exchange Google OAuth code.' },
        'Authentication failed. You may close this window.'
      );
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return renderPopupHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'Missing Google access token.' },
        'Authentication failed. You may close this window.'
      );
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });

    if (!profileRes.ok) {
      return renderPopupHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'Failed to fetch Google profile.' },
        'Authentication failed. You may close this window.'
      );
    }

    const profile = (await profileRes.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!profile.email) {
      return renderPopupHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'Google account email unavailable.' },
        'Authentication failed. You may close this window.'
      );
    }

    const { user, isNewUser } = await upsertGoogleUserWithStatus({
      email: profile.email,
      displayName: profile.name || profile.email.split('@')[0],
      photoUrl: profile.picture || '',
    });

    if (isNewUser) {
      try {
        await notifyAdminOfNewUserSignup({
          userId: user.id,
          displayName: user.displayName,
          email: user.email,
          authProvider: 'google',
        });
      } catch (notifyError) {
        console.error('Google signup email alert dispatch failed:', notifyError);
      }
    }

    if (user.isSuspended && !isAdminEmail(user.email)) {
      const res = renderPopupHtml(
        {
          type: 'OAUTH_AUTH_ERROR',
          error: 'Your account has been suspended by an administrator.',
        },
        'This account has been suspended. You may close this window.'
      );
      res.cookies.delete('monograph_oauth_state');
      return res;
    }

    if (user.mfaEnabled && user.totpSecret) {
      const mfaChallengeToken = createMfaChallengeToken(user.id);
      const res = renderPopupHtml(
        { type: 'OAUTH_AUTH_MFA', mfaChallengeToken },
        'Authenticator verification required. Returning to blozee...'
      );
      res.cookies.delete('monograph_oauth_state');
      return res;
    }

    const sessionToken = createSessionToken(user.id);
    const res = renderPopupHtml(
      { type: 'OAUTH_AUTH_SUCCESS', token: sessionToken },
      'Authentication successful. Closing window...'
    );
    res.cookies.delete('monograph_oauth_state');
    setSessionCookie(res, sessionToken);
    return res;
  } catch (error) {
    console.error('Google OAuth callback error:', error);
    return renderPopupHtml(
      { type: 'OAUTH_AUTH_ERROR', error: 'Unexpected OAuth error.' },
      'Authentication failed. You may close this window.'
    );
  }
}
