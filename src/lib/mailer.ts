import { Resend } from 'resend';
import { createSignupAlertLog, getAdminSettings } from '@/db/queries.ts';

export type DeliveryChannel = 'resend' | 'none';

export interface EmailDeliveryResult {
  status: 'sent' | 'disabled' | 'not_configured' | 'failed';
  channel: DeliveryChannel;
  messageId?: string;
  errorMessage?: string;
}

export interface EmailDeliveryConfigSummary {
  configured: boolean;
  activeChannel: DeliveryChannel;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveAppBaseUrl(request?: { headers: Headers }): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/$/, '');
  }
  if (request) {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
    const isLocalHost = Boolean(
      host && (host.startsWith('localhost') || host.startsWith('127.0.0.1'))
    );
    const proto = request.headers.get('x-forwarded-proto') || (isLocalHost ? 'http' : 'https');
    if (host) {
      return `${proto}://${host}`.replace(/\/$/, '');
    }
  }
  return 'https://blozee.org';
}

export function getEmailDeliveryStatus(): EmailDeliveryConfigSummary {
  if (process.env.RESEND_API_KEY?.trim()) {
    return { configured: true, activeChannel: 'resend' };
  }
  return { configured: false, activeChannel: 'none' };
}

export async function dispatchEmailMessage(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  eventMeta?: Record<string, unknown>;
}): Promise<EmailDeliveryResult> {
  const fromAddress = process.env.MAIL_FROM?.trim() || 'blozee <onboarding@resend.dev>';

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const { data, error } = await resend.emails.send({
        from: fromAddress,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      if (error) {
        return {
          status: 'failed',
          channel: 'resend',
          errorMessage: error.message || 'Resend API rejected the email request.',
        };
      }
      return {
        status: 'sent',
        channel: 'resend',
        messageId: data?.id,
      };
    } catch (error) {
      return {
        status: 'failed',
        channel: 'resend',
        errorMessage: error instanceof Error ? error.message : 'Resend request failed',
      };
    }
  }

  return {
    status: 'not_configured',
    channel: 'none',
    errorMessage:
      'Set RESEND_API_KEY in server secrets to deliver live emails.',
  };
}

export async function sendVerificationEmail(input: {
  to: string;
  displayName: string;
  token: string;
  appUrl?: string;
}): Promise<EmailDeliveryResult> {
  const baseUrl = (input.appUrl || resolveAppBaseUrl()).replace(/\/$/, '');
  const verifyUrl = `${baseUrl}/auth?mode=verify&token=${encodeURIComponent(input.token)}`;
  const safeName = escapeHtml(input.displayName || 'Writer');
  const safeVerifyUrl = escapeHtml(verifyUrl);
  const safeToken = escapeHtml(input.token);

  const subject = 'Verify your blozee email address';
  const text = [
    `Hi ${input.displayName || 'Writer'},`,
    '',
    'Welcome to blozee. Verify your email address to unlock essay publishing, likes, and comments:',
    verifyUrl,
    '',
    `Or paste this verification code on the verification screen (valid for 60 minutes):`,
    input.token,
    '',
    'If you did not create a blozee account, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f0f2f5; padding:24px; color:#1c1917;">
      <div style="max-width:540px; margin:0 auto; background:#ffffff; border:1px solid #e7e5e4; border-radius:12px; padding:28px;">
        <p style="margin:0 0 8px; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#9a3412;">
          blozee · Email Verification
        </p>
        <h1 style="margin:0 0 12px; font-size:22px; font-weight:700; color:#0c0a09;">
          Verify your email address
        </h1>
        <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#44403c;">
          Hi ${safeName}, confirm your email address to start publishing essays and joining discussions on blozee.
        </p>
        <p style="margin:0 0 22px;">
          <a href="${safeVerifyUrl}" style="display:inline-block; background:#9a3412; color:#ffffff; text-decoration:none; font-size:14px; font-weight:600; padding:12px 22px; border-radius:8px;">
            Verify Email Address
          </a>
        </p>
        <div style="background:#fafaf9; border:1px solid #e7e5e4; border-radius:8px; padding:14px; font-size:12px; color:#57534e;">
          <p style="margin:0 0 6px; font-weight:600;">Verification Code (valid for 60 minutes):</p>
          <p style="margin:0; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; word-break:break-all; color:#0c0a09;">
            ${safeToken}
          </p>
        </div>
        <p style="margin:18px 0 0; font-size:12px; color:#78716c;">
          If you did not request this email, no action is needed.
        </p>
      </div>
    </div>
  `.trim();

  return dispatchEmailMessage({
    to: input.to,
    subject,
    text,
    html,
    eventMeta: { type: 'email_verify' },
  });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  displayName: string;
  token: string;
  appUrl?: string;
}): Promise<EmailDeliveryResult> {
  const baseUrl = (input.appUrl || resolveAppBaseUrl()).replace(/\/$/, '');
  const resetUrl = `${baseUrl}/auth?mode=reset&token=${encodeURIComponent(input.token)}`;
  const safeName = escapeHtml(input.displayName || 'there');
  const safeResetUrl = escapeHtml(resetUrl);
  const safeToken = escapeHtml(input.token);

  const subject = 'Reset your blozee password';
  const text = [
    `Hi ${input.displayName || 'there'},`,
    '',
    'We received a request to reset your blozee password. Use the link below (valid for 30 minutes):',
    resetUrl,
    '',
    'Or paste this recovery token on the password reset page:',
    input.token,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f0f2f5; padding:24px; color:#1c1917;">
      <div style="max-width:540px; margin:0 auto; background:#ffffff; border:1px solid #e7e5e4; border-radius:12px; padding:28px;">
        <p style="margin:0 0 8px; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#9a3412;">
          blozee · Account Security
        </p>
        <h1 style="margin:0 0 12px; font-size:22px; font-weight:700; color:#0c0a09;">
          Reset your password
        </h1>
        <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#44403c;">
          Hi ${safeName}, click the button below to choose a new password for your blozee account. This link expires in 30 minutes.
        </p>
        <p style="margin:0 0 22px;">
          <a href="${safeResetUrl}" style="display:inline-block; background:#9a3412; color:#ffffff; text-decoration:none; font-size:14px; font-weight:600; padding:12px 22px; border-radius:8px;">
            Reset Password
          </a>
        </p>
        <div style="background:#fafaf9; border:1px solid #e7e5e4; border-radius:8px; padding:14px; font-size:12px; color:#57534e;">
          <p style="margin:0 0 6px; font-weight:600;">Recovery Token:</p>
          <p style="margin:0; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; word-break:break-all; color:#0c0a09;">
            ${safeToken}
          </p>
        </div>
        <p style="margin:18px 0 0; font-size:12px; color:#78716c;">
          If you didn't request this change, your existing password remains unchanged.
        </p>
      </div>
    </div>
  `.trim();

  return dispatchEmailMessage({
    to: input.to,
    subject,
    text,
    html,
    eventMeta: { type: 'password_reset' },
  });
}

export async function sendPasswordChangeConfirmEmail(input: {
  to: string;
  displayName: string;
  token: string;
  appUrl?: string;
}): Promise<EmailDeliveryResult> {
  const baseUrl = (input.appUrl || resolveAppBaseUrl()).replace(/\/$/, '');
  const confirmUrl = `${baseUrl}/settings?section=security&passwordToken=${encodeURIComponent(input.token)}`;
  const safeName = escapeHtml(input.displayName || 'there');
  const safeConfirmUrl = escapeHtml(confirmUrl);
  const safeToken = escapeHtml(input.token);

  const subject = 'Confirm your blozee password change';
  const text = [
    `Hi ${input.displayName || 'there'},`,
    '',
    'We received a request to change the password on your blozee account.',
    'Confirm and set your new password using the link below (valid for 30 minutes):',
    confirmUrl,
    '',
    'Or paste this confirmation token in Security settings:',
    input.token,
    '',
    'If you did not request this change, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f0f2f5; padding:24px; color:#1c1917;">
      <div style="max-width:540px; margin:0 auto; background:#ffffff; border:1px solid #e7e5e4; border-radius:12px; padding:28px;">
        <p style="margin:0 0 8px; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#9a3412;">
          blozee · Account Security
        </p>
        <h1 style="margin:0 0 12px; font-size:22px; font-weight:700; color:#0c0a09;">
          Confirm password change
        </h1>
        <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#44403c;">
          Hi ${safeName}, click below to confirm this request and update your password. This token expires in 30 minutes.
        </p>
        <p style="margin:0 0 22px;">
          <a href="${safeConfirmUrl}" style="display:inline-block; background:#9a3412; color:#ffffff; text-decoration:none; font-size:14px; font-weight:600; padding:12px 22px; border-radius:8px;">
            Confirm Password Change
          </a>
        </p>
        <div style="background:#fafaf9; border:1px solid #e7e5e4; border-radius:8px; padding:14px; font-size:12px; color:#57534e;">
          <p style="margin:0 0 6px; font-weight:600;">Confirmation Token:</p>
          <p style="margin:0; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; word-break:break-all; color:#0c0a09;">
            ${safeToken}
          </p>
        </div>
        <p style="margin:18px 0 0; font-size:12px; color:#78716c;">
          If you did not initiate this request, your password remains unchanged.
        </p>
      </div>
    </div>
  `.trim();

  return dispatchEmailMessage({
    to: input.to,
    subject,
    text,
    html,
    eventMeta: { type: 'password_change_confirm' },
  });
}

function buildNewSignupEmailContent(input: {
  displayName: string;
  email: string;
  authProvider: 'email' | 'google';
  userId: number;
  createdAtIso: string;
  isTest?: boolean;
}) {
  const safeName = escapeHtml(input.displayName);
  const safeEmail = escapeHtml(input.email);
  const safeProvider = escapeHtml(
    input.authProvider === 'google' ? 'Google OAuth' : 'Email & Password'
  );
  const safeDate = escapeHtml(new Date(input.createdAtIso).toUTCString());
  const appUrl = resolveAppBaseUrl();
  const safeAppUrl = escapeHtml(appUrl);
  const badgeText = input.isTest ? 'Test Notification' : 'New Account Created';

  const subject = input.isTest
    ? `[blozee] Test: New user signup email alerts are active`
    : `[blozee] New user registered: ${input.displayName} (${input.email})`;

  const text = [
    `${badgeText} on blozee`,
    '',
    `Name: ${input.displayName}`,
    `Email: ${input.email}`,
    `Method: ${input.authProvider === 'google' ? 'Google OAuth' : 'Email & Password'}`,
    `User ID: #${input.userId}`,
    `Time: ${new Date(input.createdAtIso).toUTCString()}`,
    '',
    `Manage alert settings: ${appUrl}/admin`,
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f0f2f5; padding:24px; color:#1c1917;">
      <div style="max-width:540px; margin:0 auto; background:#ffffff; border:1px solid #e7e5e4; border-radius:12px; padding:24px;">
        <p style="margin:0 0 8px; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:#9a3412;">
          blozee · ${badgeText}
        </p>
        <h1 style="margin:0 0 16px; font-size:20px; font-weight:700; color:#0c0a09;">
          ${input.isTest ? 'Signup Email Alerts Test' : 'A new user created an account'}
        </h1>
        <div style="background:#fafaf9; border:1px solid #e7e5e4; border-radius:8px; padding:16px; font-size:14px; line-height:1.6;">
          <p style="margin:0 0 6px;"><strong>Display Name:</strong> ${safeName}</p>
          <p style="margin:0 0 6px;"><strong>Email Address:</strong> ${safeEmail}</p>
          <p style="margin:0 0 6px;"><strong>Signup Method:</strong> ${safeProvider}</p>
          <p style="margin:0 0 6px;"><strong>Account ID:</strong> #${input.userId}</p>
          <p style="margin:0;"><strong>Timestamp:</strong> ${safeDate}</p>
        </div>
        <p style="margin:18px 0 0; font-size:12px; color:#78716c;">
          You received this notification because New Account Signup Email Alerts are enabled in
          <a href="${safeAppUrl}/admin" style="color:#9a3412; text-decoration:underline;">blozee Admin Console</a>.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}

export async function notifyAdminOfNewUserSignup(input: {
  userId: number;
  displayName: string;
  email: string;
  authProvider: 'email' | 'google';
}): Promise<EmailDeliveryResult> {
  const settings = await getAdminSettings();
  const recipient = settings.signupAlertRecipient.trim().toLowerCase();

  if (!settings.signupEmailAlertEnabled) {
    await createSignupAlertLog({
      newUserId: input.userId,
      newUserEmail: input.email,
      newUserName: input.displayName,
      authProvider: input.authProvider,
      recipientEmail: recipient,
      deliveryStatus: 'disabled',
      deliveryChannel: 'none',
      errorMessage: 'Signup email alert option is disabled.',
    });
    return { status: 'disabled', channel: 'none' };
  }

  const createdAtIso = new Date().toISOString();
  const { subject, text, html } = buildNewSignupEmailContent({
    ...input,
    createdAtIso,
  });

  const result = await dispatchEmailMessage({
    to: recipient,
    subject,
    text,
    html,
    eventMeta: {
      userId: input.userId,
      userEmail: input.email,
      userName: input.displayName,
      authProvider: input.authProvider,
      createdAt: createdAtIso,
    },
  });

  await createSignupAlertLog({
    newUserId: input.userId,
    newUserEmail: input.email,
    newUserName: input.displayName,
    authProvider: input.authProvider,
    recipientEmail: recipient,
    deliveryStatus: result.status,
    deliveryChannel: result.channel,
    errorMessage: result.errorMessage,
  });

  return result;
}

export async function sendSignupAlertTestEmail(input: {
  adminUserId: number;
  adminDisplayName: string;
  adminEmail: string;
  recipientEmail: string;
}): Promise<EmailDeliveryResult> {
  const createdAtIso = new Date().toISOString();
  const { subject, text, html } = buildNewSignupEmailContent({
    userId: input.adminUserId,
    displayName: input.adminDisplayName,
    email: input.adminEmail,
    authProvider: 'email',
    createdAtIso,
    isTest: true,
  });

  return dispatchEmailMessage({
    to: input.recipientEmail,
    subject,
    text,
    html,
    eventMeta: {
      isTest: true,
      recipientEmail: input.recipientEmail,
      createdAt: createdAtIso,
    },
  });
}
