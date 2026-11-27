'use client';

import { KeyRound, MailCheck, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import type { AuthUser } from '@/lib/types';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'mfa' | 'verify';

export default function AuthPage() {
  const router = useRouter();
  const { user, setAuthSession, refreshUser, apiFetch } = useApp();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [verifyTokenInput, setVerifyTokenInput] = useState('');
  const [issuedVerifyPreview, setIssuedVerifyPreview] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [oauthSetupUri, setOauthSetupUri] = useState('');
  const autoVerifyTriggeredRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    const tok = params.get('token');
    if (m === 'signup') setMode('signup');
    if (m === 'reset' && tok) {
      setMode('reset');
      setResetToken(tok);
    }
    if (m === 'verify') {
      setMode('verify');
      if (tok && !autoVerifyTriggeredRef.current) {
        autoVerifyTriggeredRef.current = true;
        setVerifyTokenInput(tok);
        setSubmitting(true);
        setError('');
        setInfo('Verifying your email address...');
        void apiFetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: tok.trim() }),
        })
          .then(async (res) => {
            const data = (await res.json().catch(() => ({}))) as {
              verified?: boolean;
              user?: AuthUser;
              error?: string;
            };
            if (!res.ok) {
              setInfo('');
              setError(data.error || 'Verification link is invalid or expired.');
              return;
            }
            if (data.user) setAuthSession(data.user);
            await refreshUser();
            setInfo('Email verified! Redirecting to your profile...');
            router.replace('/profile');
          })
          .catch(() => {
            setInfo('');
            setError('Unable to verify email right now.');
          })
          .finally(() => {
            setSubmitting(false);
          });
      }
    }
  }, [apiFetch, refreshUser, router, setAuthSession]);

  useEffect(() => {
    if (user && mode !== 'verify' && mode !== 'mfa') {
      router.replace('/profile');
    }
  }, [mode, router, user]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const origin = event.origin;
      if (
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost') &&
        origin !== window.location.origin
      ) {
        return;
      }

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (event.data.token) {
          setAuthSession(null, String(event.data.token));
        }
        await refreshUser();
        router.push('/profile');
      } else if (event.data?.type === 'OAUTH_AUTH_MFA') {
        setMfaChallengeToken(String(event.data.mfaChallengeToken || ''));
        setMode('mfa');
        setInfo('Enter the 6-digit code from your authenticator app.');
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        setError(String(event.data.error || 'Google authentication failed.'));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshUser, router, setAuthSession]);

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');
    setOauthSetupUri('');
    try {
      const res = await fetch('/api/auth/google/url');
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
        code?: string;
        redirectUri?: string;
      };

      if (!res.ok || !data.url) {
        setError(data.error || 'Google OAuth is not available yet.');
        if (data.redirectUri) setOauthSetupUri(data.redirectUri);
        return;
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=540,height=660');
      if (!popup) {
        setError('Please allow popups for this site to continue with Google.');
      }
    } catch {
      setError('Unable to reach Google sign-in service.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        mfaRequired?: boolean;
        mfaChallengeToken?: string;
        user?: AuthUser;
        token?: string;
        error?: string;
      };

      if (!res.ok) {
        setError(data.error || 'Unable to sign in.');
        return;
      }

      if (data.mfaRequired && data.mfaChallengeToken) {
        setMfaChallengeToken(data.mfaChallengeToken);
        setMode('mfa');
        setInfo('Two-factor authentication is enabled on this account.');
        return;
      }

      if (data.user) {
        setAuthSession(data.user, data.token);
        router.push('/profile');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          displayName,
          ...(username.trim() ? { username: username.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AuthUser;
        token?: string;
        emailSent?: boolean;
        verificationToken?: string;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setError(data.error || 'Unable to create account.');
        return;
      }

      setAuthSession(data.user, data.token);
      if (data.emailSent) {
        setIssuedVerifyPreview('');
        setVerifyTokenInput('');
        setMode('verify');
        setInfo(
          `Account created! A verification link has been sent to ${data.user.email}. Check your inbox or enter the code below.`
        );
      } else {
        if (data.verificationToken) {
          setIssuedVerifyPreview(data.verificationToken);
          setVerifyTokenInput(data.verificationToken);
        }
        setMode('verify');
        setInfo('Account created. Please verify your email address to unlock publishing.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verifyTokenInput.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        user?: AuthUser;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Verification failed.');
        return;
      }
      if (data.user) setAuthSession(data.user);
      await refreshUser();
      router.push('/profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setError('');
    setInfo('');
    setResendingVerify(true);
    try {
      const res = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resend' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        emailSent?: boolean;
        alreadyVerified?: boolean;
        verificationToken?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to resend verification email.');
        return;
      }
      if (data.alreadyVerified) {
        await refreshUser();
        router.push('/profile');
        return;
      }
      if (data.emailSent) {
        setIssuedVerifyPreview('');
        setInfo(`Verification email re-sent to ${user?.email || email}. Check your inbox.`);
      } else if (data.verificationToken) {
        setIssuedVerifyPreview(data.verificationToken);
        setVerifyTokenInput(data.verificationToken);
        setInfo('Verification code generated below.');
      }
    } finally {
      setResendingVerify(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/mfa-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mfaChallengeToken, code: mfaCode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: AuthUser;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error || 'Invalid authenticator code.');
        return;
      }
      setAuthSession(data.user, data.token);
      router.push('/profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', email }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        sent?: boolean;
        emailConfigured?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to send recovery email.');
        return;
      }
      setInfo(
        data.emailConfigured
          ? data.message || 'Recovery email dispatched.'
          : 'Recovery request recorded. Configure RESEND_API_KEY in Secrets to send reset emails externally, or paste a recovery token below.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm',
          token: resetToken,
          newPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { reset?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to reset password.');
        return;
      }
      setInfo('Password updated. You can now sign in.');
      setMode('login');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-14 sm:py-20">
      <div className="border border-stone-200 dark:border-stone-800 rounded-2xl bg-white dark:bg-[#161922] p-7 sm:p-8 shadow-sm">
        {(mode === 'login' || mode === 'signup') && (
          <>
            <h1 className="text-3xl font-semibold text-stone-950 dark:text-stone-50 mb-1.5">
              {mode === 'signup' ? 'Join blozee' : 'Welcome back'}
            </h1>
            <p className="text-sm text-stone-500 dark:text-stone-400 mb-6">
              {mode === 'signup'
                ? 'Create an author account to publish and join the conversation.'
                : 'Sign in with Google or your email and password.'}
            </p>

            {/* Segmented Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#1c1f26] text-stone-950 dark:text-stone-50 shadow-sm'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                  setInfo('');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-[#1c1f26] text-stone-950 dark:text-stone-50 shadow-sm'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                Sign Up
              </button>
            </div>

            {/* Google OAuth 2.0 Button */}
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              className="w-full py-2.5 px-4 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#101216] hover:bg-stone-50 dark:hover:bg-stone-900 text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center justify-center gap-2.5 transition-colors"
            >
              <span className="w-5 h-5 rounded-full bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold inline-flex items-center justify-center">
                G
              </span>
              Continue with Google
            </button>

            {oauthSetupUri && (
              <div className="mt-3 p-3 rounded-lg bg-stone-50 dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-400 break-all">
                Authorized redirect URI: <code className="font-mono">{oauthSetupUri}</code>
              </div>
            )}

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-stone-200 dark:border-stone-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-white dark:bg-[#161922] text-stone-400">
                  or with email
                </span>
              </div>
            </div>
          </>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {info && (
          <div className="mb-4 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
            {info}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError('');
                    setInfo('');
                  }}
                  className="text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                minLength={2}
                maxLength={80}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Username <span className="text-stone-400">(optional, used for profile URL)</span>
              </label>
              <div className="flex items-center rounded-lg border border-stone-300 dark:border-stone-700 focus-within:border-[#9a3412] dark:focus-within:border-[#ea8c55] overflow-hidden">
                <span className="pl-3.5 pr-1 text-sm text-stone-400 select-none">@</span>
                <input
                  type="text"
                  value={username}
                  onChange={(e) =>
                    setUsername(
                      e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '')
                    )
                  }
                  placeholder="your-handle"
                  maxLength={30}
                  className="w-full pr-3.5 py-2.5 text-sm bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Password (8+ characters)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        )}

        {mode === 'verify' && (
          <form onSubmit={handleVerifyEmail} className="space-y-4">
            <MailCheck className="w-8 h-8 text-[#9a3412] dark:text-[#ea8c55]" />
            <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50">
              Verify your email
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Confirm your email verification token to enable publishing, liking,
              and commenting.
            </p>
            {issuedVerifyPreview && (
              <div className="p-3 rounded-lg bg-stone-100 dark:bg-stone-900 text-xs font-mono break-all">
                Verification token: {issuedVerifyPreview}
              </div>
            )}
            <input
              type="text"
              value={verifyTokenInput}
              onChange={(e) => setVerifyTokenInput(e.target.value)}
              placeholder="Paste verification token"
              required
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent font-mono"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Verifying...' : 'Confirm Verification'}
            </button>
            {user && (
              <button
                type="button"
                disabled={resendingVerify}
                onClick={() => void handleResendVerification()}
                className="w-full py-2 px-4 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-900 disabled:opacity-50 transition-colors"
              >
                {resendingVerify ? 'Sending...' : 'Resend verification email'}
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push('/profile')}
              className="w-full py-2 text-xs text-stone-500 hover:underline"
            >
              Skip for now and go to Profile
            </button>
          </form>
        )}

        {mode === 'mfa' && (
          <form onSubmit={handleMfaSubmit} className="space-y-4">
            <ShieldCheck className="w-8 h-8 text-[#9a3412] dark:text-[#ea8c55]" />
            <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50">
              Two-Factor Verification
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Enter the 6-digit code from your authenticator app to complete sign in.
            </p>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
              placeholder="000000"
              required
              className="w-full px-4 py-3 text-center text-2xl tracking-[0.35em] font-mono rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 text-sm font-semibold transition-colors"
            >
              {submitting ? 'Verifying...' : 'Verify & Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full py-2 text-xs text-stone-500 hover:underline"
            >
              Back to Sign In
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <div className="space-y-4">
            <KeyRound className="w-8 h-8 text-[#9a3412] dark:text-[#ea8c55]" />
            <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50">
              Password Recovery
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Enter your account email to receive password recovery instructions.
            </p>
            <form onSubmit={handleRequestReset} className="space-y-4">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 text-sm font-semibold transition-colors"
              >
                {submitting ? 'Sending...' : 'Send Recovery Link'}
              </button>
            </form>
            <div className="flex items-center justify-between pt-2 text-xs">
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="text-stone-600 dark:text-stone-400 hover:underline"
              >
                Have a recovery token?
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-[#9a3412] dark:text-[#ea8c55] font-medium hover:underline"
              >
                Back to Sign In
              </button>
            </div>
          </div>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleConfirmReset} className="space-y-4">
            <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50">
              Set New Password
            </h1>
            <input
              type="text"
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder="Recovery token"
              required
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent font-mono"
            />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (8+ characters)"
              minLength={8}
              required
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent"
            />
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 text-sm font-semibold transition-colors"
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full py-2 text-xs text-stone-500 hover:underline"
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
