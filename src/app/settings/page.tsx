'use client';

import {
  Bell,
  CheckCircle2,
  Github,
  Globe,
  ImagePlus,
  KeyRound,
  Linkedin,
  LogOut,
  Mail,
  MailWarning,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Twitter,
  Upload,
  User,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ImageEditorModal from '@/components/ImageEditorModal';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import SafeImage from '@/components/SafeImage';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { GENERATED_ASSETS, VALIDATION_LIMITS } from '@/lib/constants';
import { getUserProfilePath, uploadImageToR2 } from '@/lib/sanitize';
import type { AuthUser, SignupAlertLogItem, SignupAlertSettings } from '@/lib/types';

const SUGGESTED_SKILLS = [
  'TypeScript',
  'System Design',
  'UI/UX Design',
  'Product Strategy',
  'AI Engineering',
  'Technical Writing',
  'Architecture',
  'Data Science',
];

export default function SettingsPage() {
  const router = useRouter();
  const {
    user,
    authLoading,
    apiFetch,
    setAuthSession,
    signOut,
    pushPermission,
    requestPushPermission,
    resolveMediaUrl,
  } = useApp();

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [twitterUrl, setTwitterUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [editorTarget, setEditorTarget] = useState<{
    kind: 'avatar' | 'banner';
    imageSrc: string;
    fileName: string;
    isObjectUrl?: boolean;
  } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Email verification
  const [verifyTokenPreview, setVerifyTokenPreview] = useState('');

  // MFA setup
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaUri, setMfaUri] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');
  const [activeSection, setActiveSection] = useState<string>('general');

  // Change password (inline new password + old password confirmation dialog)
  const [passwordFormOpen, setPasswordFormOpen] = useState(false);
  const [oldPasswordModalOpen, setOldPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [oldPasswordError, setOldPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Admin signup email alerts
  const [alertEnabled, setAlertEnabled] = useState(true);
  const [alertRecipient, setAlertRecipient] = useState('devnaxrul@gmail.com');
  const [alertLogs, setAlertLogs] = useState<SignupAlertLogItem[]>([]);
  const [deliveryChannel, setDeliveryChannel] = useState<'resend' | 'none'>('none');
  const [deliveryConfigured, setDeliveryConfigured] = useState(false);
  const [alertLoading, setAlertLoading] = useState(false);
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertTesting, setAlertTesting] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/auth?mode=login');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sec = params.get('section');
    if (sec && ['general', 'skills', 'socials', 'notifications', 'security', 'alerts'].includes(sec)) {
      setActiveSection(sec);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    setUsername(user.username || '');
    setDisplayName(user.displayName);
    setBio(user.bio);
    setPhotoUrl(user.photoUrl);
    setBannerUrl(user.bannerUrl);
    setWebsiteUrl(user.websiteUrl);
    setTwitterUrl(user.twitterUrl);
    setGithubUrl(user.githubUrl);
    setLinkedinUrl(user.linkedinUrl);
    setSkills(Array.isArray(user.skills) ? user.skills : []);
  }, [user]);

  const isAdminUser = Boolean(user?.isAdmin);

  useEffect(() => {
    if (!isAdminUser) return;
    let cancelled = false;
    setAlertLoading(true);
    void apiFetch('/api/admin/signup-alerts')
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          settings?: SignupAlertSettings;
          logs?: SignupAlertLogItem[];
          deliveryConfig?: {
            configured: boolean;
            activeChannel: 'resend' | 'none';
          };
        };
      })
      .then((data) => {
        if (cancelled || !data) return;
        if (data.settings) {
          setAlertEnabled(data.settings.signupEmailAlertEnabled);
          setAlertRecipient(data.settings.signupAlertRecipient);
        }
        if (Array.isArray(data.logs)) {
          setAlertLogs(data.logs);
        }
        if (data.deliveryConfig) {
          setDeliveryConfigured(data.deliveryConfig.configured);
          setDeliveryChannel(data.deliveryConfig.activeChannel);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAlertLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, isAdminUser]);

  if (authLoading || !user) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          <div className="w-full lg:w-64 xl:w-72 h-72 rounded-xl bg-transparent animate-pulse" />
          <div className="flex-1 space-y-6">
            <div className="h-44 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            <div className="h-64 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
          </div>
          <div className="hidden lg:block lg:w-64 xl:w-72 h-64 rounded-xl bg-stone-200/50 dark:bg-stone-800/40 animate-pulse" />
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await apiFetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          displayName,
          bio,
          skills,
          photoUrl,
          bannerUrl,
          websiteUrl,
          twitterUrl,
          githubUrl,
          linkedinUrl,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || 'Unable to save settings.');
        return;
      }
      setAuthSession(data.user);
      setMessage('All profile settings saved.');
    } finally {
      setSaving(false);
    }
  };

  const saveMediaToProfile = async (
    updates: { photoUrl?: string; bannerUrl?: string },
    successMessage: string
  ) => {
    const res = await apiFetch('/api/auth/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        displayName,
        bio,
        skills,
        photoUrl: updates.photoUrl !== undefined ? updates.photoUrl : photoUrl,
        bannerUrl: updates.bannerUrl !== undefined ? updates.bannerUrl : bannerUrl,
        websiteUrl,
        twitterUrl,
        githubUrl,
        linkedinUrl,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Unable to save image to profile.');
    }
    setAuthSession(data.user);
    setMessage(successMessage);
  };

  const openImageEditorForFile = (kind: 'avatar' | 'banner', file: File) => {
    setError('');
    setMessage('');
    const objectUrl = URL.createObjectURL(file);
    setEditorTarget({
      kind,
      imageSrc: objectUrl,
      fileName: file.name || `${kind}.jpg`,
      isObjectUrl: true,
    });
  };

  const closeImageEditor = () => {
    if (editorTarget?.isObjectUrl) {
      URL.revokeObjectURL(editorTarget.imageSrc);
    }
    setEditorTarget(null);
  };

  const handleSaveEditedMedia = async (blob: Blob) => {
    if (!editorTarget) return;
    const { kind, fileName } = editorTarget;
    setError('');
    setMessage('');
    if (kind === 'avatar') setUploadingAvatar(true);
    else setUploadingBanner(true);
    try {
      const editedFile = new File([blob], fileName, {
        type: blob.type || 'image/jpeg',
      });
      const uploadedUrl = await uploadImageToR2(
        editedFile,
        kind === 'avatar' ? 'avatars' : 'banners',
        apiFetch,
        { maxWidth: kind === 'avatar' ? 512 : 1600 }
      );
      if (kind === 'avatar') {
        setPhotoUrl(uploadedUrl);
        await saveMediaToProfile({ photoUrl: uploadedUrl }, 'Profile photo updated.');
      } else {
        setBannerUrl(uploadedUrl);
        await saveMediaToProfile({ bannerUrl: uploadedUrl }, 'Profile banner updated.');
      }
      closeImageEditor();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : kind === 'avatar'
            ? 'Unable to upload profile photo.'
            : 'Unable to upload banner image.'
      );
    } finally {
      if (kind === 'avatar') setUploadingAvatar(false);
      else setUploadingBanner(false);
    }
  };

  const handleRequestEmailVerify = async () => {
    setError('');
    setMessage('');
    const res = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resend' }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      emailSent?: boolean;
      alreadyVerified?: boolean;
      verificationToken?: string;
      errorMessage?: string;
      error?: string;
    };
    if (!res.ok) {
      setError(data.error || 'Unable to send verification email.');
      return;
    }
    if (data.alreadyVerified) {
      setMessage('Your email address is already verified.');
      return;
    }
    if (data.emailSent) {
      setVerifyTokenPreview('');
      setMessage(
        `Verification link sent to ${user.email}. Check your inbox to complete verification.`
      );
      return;
    }
    if (data.verificationToken) {
      setVerifyTokenPreview(data.verificationToken);
      if (data.errorMessage) {
        setMessage(
          `Direct inbox delivery unavailable (${data.errorMessage}). Click "Confirm Verification Now" to verify directly.`
        );
      }
    }
  };

  const handleConfirmEmailVerify = async () => {
    if (!verifyTokenPreview) return;
    const res = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyTokenPreview }),
    });
    const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
    if (!res.ok) {
      setError(data.error || 'Verification failed.');
      return;
    }
    if (data.user) setAuthSession(data.user);
    setVerifyTokenPreview('');
    setMessage('Email address verified.');
  };

  const handleStartMfaSetup = async () => {
    setError('');
    const res = await apiFetch('/api/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'setup' }),
    });
    const data = (await res.json().catch(() => ({}))) as { secret?: string; otpauthUri?: string };
    if (data.secret) {
      setMfaSecret(data.secret);
      setMfaUri(data.otpauthUri || '');
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await apiFetch('/api/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'enable', secret: mfaSecret, code: mfaCode }),
    });
    const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
    if (!res.ok || !data.user) {
      setError(data.error || 'Invalid authenticator code.');
      return;
    }
    setAuthSession(data.user);
    setMfaSecret('');
    setMfaUri('');
    setMfaCode('');
    setMessage('Two-factor authentication enabled.');
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await apiFetch('/api/auth/mfa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disable', code: mfaDisableCode }),
    });
    const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
    if (!res.ok || !data.user) {
      setError(data.error || 'Unable to disable MFA.');
      return;
    }
    setAuthSession(data.user);
    setMfaDisableCode('');
    setMessage('Two-factor authentication disabled.');
  };

  const handleOpenOldPasswordConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setOldPasswordError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setCurrentPassword('');
    setOldPasswordModalOpen(true);
  };

  const handleConfirmPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setOldPasswordError('');
    if (!currentPassword) {
      setOldPasswordError('Please enter your current password.');
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        updated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.updated) {
        setOldPasswordError(data.error || 'Unable to update password.');
        return;
      }
      setOldPasswordModalOpen(false);
      setPasswordFormOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setOldPasswordError('');
      setMessage('Your password has been changed.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSaveSignupAlertSettings = async (nextEnabledOverride?: boolean) => {
    setAlertSaving(true);
    setError('');
    setMessage('');
    const targetEnabled =
      typeof nextEnabledOverride === 'boolean' ? nextEnabledOverride : alertEnabled;
    try {
      const res = await apiFetch('/api/admin/signup-alerts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signupEmailAlertEnabled: targetEnabled,
          signupAlertRecipient: alertRecipient,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        settings?: SignupAlertSettings;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setError(data.error || 'Unable to update signup email alert settings.');
        return;
      }
      setAlertEnabled(data.settings.signupEmailAlertEnabled);
      setAlertRecipient(data.settings.signupAlertRecipient);
      setMessage(
        data.settings.signupEmailAlertEnabled
          ? `New account email alerts active for ${data.settings.signupAlertRecipient}.`
          : 'New account signup email alerts paused.'
      );
    } finally {
      setAlertSaving(false);
    }
  };

  const handleSendTestSignupAlert = async () => {
    setAlertTesting(true);
    setError('');
    setMessage('');
    try {
      const res = await apiFetch('/api/admin/signup-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as {
        result?: {
          status: 'sent' | 'disabled' | 'not_configured' | 'failed';
          channel: string;
          errorMessage?: string;
        };
        recipientEmail?: string;
        error?: string;
      };
      if (!res.ok || !data.result) {
        setError(data.error || 'Unable to dispatch test signup email.');
        return;
      }
      if (data.result.status === 'sent') {
        setMessage(
          `Test signup email sent to ${data.recipientEmail || alertRecipient} via ${data.result.channel}.`
        );
      } else if (data.result.status === 'not_configured') {
        setError(
          data.result.errorMessage ||
            'No email provider key is configured yet. Add RESEND_API_KEY in server secrets to deliver live emails.'
        );
      } else {
        setError(data.result.errorMessage || 'Test email delivery failed.');
      }
    } finally {
      setAlertTesting(false);
    }
  };

  const scrollToSection = (sectionId: string) => {
    setActiveSection(sectionId);
    setError('');
    setMessage('');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const settingsMenuItems = [
    { id: 'general', label: 'General', icon: User },
    { id: 'skills', label: 'Skills & Expertise', icon: Sparkles },
    { id: 'socials', label: 'Social Links', icon: Globe },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
    ...(isAdminUser ? [{ id: 'alerts', label: 'Signup Alerts', icon: Mail }] : []),
  ];

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT COLUMN: Same Left Navigation Sidebar as Home */}
        <LeftNavSidebar />

        {/* CENTER COLUMN: Active Settings Tab Content */}
        <main className="flex-1 min-w-0 w-full space-y-4">
          {/* Mobile Section Quick Pills */}
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto px-3 pt-3 sm:px-0 sm:pt-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {settingsMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                    isActive
                      ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                      : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] text-stone-600 dark:text-stone-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

      {error && (
        <div className="mx-3 sm:mx-0 p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {message && (
        <div className="mx-3 sm:mx-0 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-800 dark:text-emerald-300">
          {message}
        </div>
      )}

      {/* TAB 1: GENERAL & PROFILE DETAILS */}
      {activeSection === 'general' && (
      <form
        id="general"
        onSubmit={handleSaveProfile}
        className="p-5 sm:p-6 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] space-y-6"
      >
        <div className="flex items-center gap-2 pb-2 border-b border-stone-200/80 dark:border-stone-800">
          <User className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
          <h2 className="text-sm font-semibold text-stone-950 dark:text-stone-100">
            General &amp; Profile Details
          </h2>
        </div>
        {/* Banner Upload */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
              Profile Banner Image
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploadingBanner}
                onClick={() => bannerInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {uploadingBanner ? 'Uploading...' : 'Upload Banner'}
              </button>
              {bannerUrl && (
                <>
                  <button
                    type="button"
                    disabled={uploadingBanner}
                    onClick={() =>
                      setEditorTarget({
                        kind: 'banner',
                        imageSrc: resolveMediaUrl(bannerUrl),
                        fileName: 'banner.jpg',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBannerUrl('');
                      void saveMediaToProfile({ bannerUrl: '' }, 'Profile banner reset to default.').catch(
                        (err) =>
                          setError(err instanceof Error ? err.message : 'Unable to reset banner.')
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Default
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="h-36 sm:h-44 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-[#101216]">
            <SafeImage
              key={bannerUrl || 'default-banner-preview'}
              src={resolveMediaUrl(bannerUrl || GENERATED_ASSETS.defaultBanner)}
              alt="Profile banner preview"
              fallbackLabel="Profile banner"
              className="w-full h-full object-cover"
            />
          </div>
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) openImageEditorForFile('banner', file);
              e.target.value = '';
            }}
          />
        </div>

        {/* Circle Avatar Upload */}
        <div className="flex items-center gap-4 pt-1">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-18 h-18 rounded-full object-cover border border-stone-200 dark:border-stone-700"
            />
          ) : (
            <span className="w-18 h-18 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xl font-semibold inline-flex items-center justify-center">
              {displayName[0]?.toUpperCase() || 'B'}
            </span>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-stone-600 dark:text-stone-400">
              Profile Photo
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingAvatar ? 'Uploading...' : 'Change Photo'}
              </button>
              {photoUrl && (
                <>
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() =>
                      setEditorTarget({
                        kind: 'avatar',
                        imageSrc: resolveMediaUrl(photoUrl),
                        fileName: 'avatar.jpg',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoUrl('');
                      void saveMediaToProfile({ photoUrl: '' }, 'Profile photo removed.').catch(
                        (err) =>
                          setError(err instanceof Error ? err.message : 'Unable to remove photo.')
                      );
                    }}
                    className="text-xs text-stone-500 dark:text-stone-400 hover:underline"
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) openImageEditorForFile('avatar', file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Username, Name, Email, Bio */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
              Username
            </label>
            <div className="flex items-center rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] focus-within:border-[#9a3412] dark:focus-within:border-[#ea8c55] overflow-hidden">
              <span className="pl-3.5 pr-1 text-sm font-medium text-stone-400 select-none">
                @
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) =>
                  setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                }
                required
                minLength={3}
                maxLength={30}
                placeholder="your-username"
                className="w-full pr-3.5 py-2.5 text-sm bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
              />
            </div>
            <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
              Public profile URL:{' '}
              <Link
                href={getUserProfilePath({
                  id: user.id,
                  username: username || user.username,
                })}
                className="font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline"
              >
                /u/{username || user.username || user.id}
              </Link>
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
              maxLength={80}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
              Account Email
            </label>
            <input
              type="email"
              value={user.email}
              disabled
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-100 dark:bg-[#101216]/60 text-stone-500 dark:text-stone-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
            Bio
          </label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={300}
            placeholder="Writer, architect, or researcher..."
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
          />
        </div>

        <div className="pt-2 flex items-center justify-end gap-3 border-t border-stone-200/80 dark:border-stone-800">
          <Link
            href="/profile"
            className="px-4 py-2 text-sm font-medium rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            View Profile
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
      )}

      {/* TAB 2: SKILLS & EXPERTISE */}
      {activeSection === 'skills' && (
        <form
          id="skills"
          onSubmit={handleSaveProfile}
          className="p-5 sm:p-6 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-200/80 dark:border-stone-800">
            <label
              htmlFor="profile-skills-input"
              className="flex items-center gap-2 text-sm font-semibold text-stone-950 dark:text-stone-100"
            >
              <Sparkles className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              <span>Skills &amp; Expertise</span>
            </label>
            <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              {skills.length}/{VALIDATION_LIMITS.SKILLS_MAX_COUNT}
            </span>
          </div>

          <div className="flex gap-2">
            <input
              id="profile-skills-input"
              type="text"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  const cleaned = skillInput.trim().slice(0, VALIDATION_LIMITS.SKILLS_MAX_LENGTH);
                  if (
                    cleaned &&
                    skills.length < VALIDATION_LIMITS.SKILLS_MAX_COUNT &&
                    !skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())
                  ) {
                    setSkills((prev) => [...prev, cleaned]);
                  }
                  setSkillInput('');
                }
              }}
              maxLength={VALIDATION_LIMITS.SKILLS_MAX_LENGTH}
              placeholder="Add a skill (e.g. Distributed Systems, Editorial Design)"
              className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
            />
            <button
              type="button"
              onClick={() => {
                const cleaned = skillInput.trim().slice(0, VALIDATION_LIMITS.SKILLS_MAX_LENGTH);
                if (
                  cleaned &&
                  skills.length < VALIDATION_LIMITS.SKILLS_MAX_COUNT &&
                  !skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())
                ) {
                  setSkills((prev) => [...prev, cleaned]);
                }
                setSkillInput('');
              }}
              disabled={!skillInput.trim() || skills.length >= VALIDATION_LIMITS.SKILLS_MAX_COUNT}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          {skills.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {skills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-800 dark:text-stone-200"
                >
                  <span>{skill}</span>
                  <button
                    type="button"
                    onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                    aria-label={`Remove ${skill}`}
                    className="text-stone-400 hover:text-red-500"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-stone-500 dark:text-stone-400 mr-1">
              Quick add:
            </span>
            {SUGGESTED_SKILLS.filter(
              (s) => !skills.some((existing) => existing.toLowerCase() === s.toLowerCase())
            ).map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={skills.length >= VALIDATION_LIMITS.SKILLS_MAX_COUNT}
                onClick={() => setSkills((prev) => [...prev, suggestion])}
                className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-dashed border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-[#9a3412] dark:hover:border-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55] disabled:opacity-40 transition-colors"
              >
                + {suggestion}
              </button>
            ))}
          </div>
          <div className="pt-3 flex items-center justify-end border-t border-stone-200/80 dark:border-stone-800">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: SOCIAL LINKS */}
      {activeSection === 'socials' && (
        <form
          id="socials"
          onSubmit={handleSaveProfile}
          className="p-5 sm:p-6 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] space-y-5"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-stone-200/80 dark:border-stone-800">
            <Globe className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
            <h2 className="text-sm font-semibold text-stone-950 dark:text-stone-100">
              Social Links
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                <Globe className="w-3.5 h-3.5" />
                Website
              </label>
              <input
                type="text"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://blozee.org"
                maxLength={240}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                <Twitter className="w-3.5 h-3.5" />
                X / Twitter
              </label>
              <input
                type="text"
                value={twitterUrl}
                onChange={(e) => setTwitterUrl(e.target.value)}
                placeholder="https://x.com/username"
                maxLength={240}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                <Github className="w-3.5 h-3.5" />
                GitHub
              </label>
              <input
                type="text"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/username"
                maxLength={240}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                <Linkedin className="w-3.5 h-3.5" />
                LinkedIn
              </label>
              <input
                type="text"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/username"
                maxLength={240}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>
          </div>
        <div className="pt-2 flex items-center justify-end gap-3 border-t border-stone-200/80 dark:border-stone-800">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
      )}

      {/* TAB 4: NOTIFICATIONS & EMAIL VERIFICATION */}
      {activeSection === 'notifications' && (
      <div id="notifications" className="space-y-4">
      <section className="p-5 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {user.emailVerified ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <MailWarning className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <div>
            <p className="text-sm font-semibold text-stone-950 dark:text-stone-100">
              {user.emailVerified ? 'Email verified' : 'Email verification required'}
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {user.emailVerified
                ? 'Your account can publish essays, like, and comment.'
                : 'Verify your email address to unlock publishing and community interactions.'}
            </p>
          </div>
        </div>

        {!user.emailVerified && !verifyTokenPreview && (
          <button
            type="button"
            onClick={() => void handleRequestEmailVerify()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Verify Email
          </button>
        )}

        {!user.emailVerified && verifyTokenPreview && (
          <button
            type="button"
            onClick={() => void handleConfirmEmailVerify()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Confirm Verification Now
          </button>
        )}
      </section>

      {/* Push Notifications */}
      <section className="p-5 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Bell className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
          <div>
            <p className="text-sm font-semibold text-stone-950 dark:text-stone-100">
              Real-Time Push Notifications
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Receive instant browser alerts when readers like or comment on your essays.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (user.pushNotificationsEnabled) {
              const res = await apiFetch('/api/auth/me', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pushNotificationsEnabled: false }),
              });
              const data = res.ok
                ? ((await res.json().catch(() => ({}))) as { user?: AuthUser })
                : {};
              if (data.user) setAuthSession(data.user);
            } else {
              await requestPushPermission();
            }
          }}
          className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
            user.pushNotificationsEnabled && pushPermission === 'granted'
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
              : 'border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
          }`}
        >
          {user.pushNotificationsEnabled ? 'Enabled (Click to Mute)' : 'Enable Alerts'}
        </button>
      </section>
      </div>
      )}

      {/* TAB 5: ADMIN SIGNUP EMAIL ALERTS */}
      {activeSection === 'alerts' && user.isAdmin && (
        <section id="alerts" className="p-6 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-stone-950 dark:text-stone-100">
                  New Account Signup Email Alerts
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Automatically send an email alert whenever a visitor creates a new account via Email or Google.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={alertLoading || alertSaving}
              onClick={() => {
                const next = !alertEnabled;
                setAlertEnabled(next);
                void handleSaveSignupAlertSettings(next);
              }}
              aria-pressed={alertEnabled}
              className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-50 ${
                alertEnabled
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
              }`}
            >
              {alertEnabled ? 'Alerts Enabled' : 'Alerts Disabled'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-3 items-end pt-2 border-t border-stone-200/80 dark:border-stone-800">
            <div>
              <label
                htmlFor="signup-alert-recipient"
                className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5"
              >
                Notification Recipient Email
              </label>
              <input
                id="signup-alert-recipient"
                type="email"
                value={alertRecipient}
                onChange={(e) => setAlertRecipient(e.target.value)}
                placeholder="devnaxrul@gmail.com"
                maxLength={160}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <button
              type="button"
              disabled={alertLoading || alertSaving}
              onClick={() => void handleSaveSignupAlertSettings()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
            >
              {alertSaving ? 'Saving...' : 'Save Option'}
            </button>

            <button
              type="button"
              disabled={alertLoading || alertTesting}
              onClick={() => void handleSendTestSignupAlert()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {alertTesting ? 'Sending...' : 'Send Test Email'}
            </button>
          </div>

          <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#101216] border border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-stone-700 dark:text-stone-300">
              Server Mail Transport:{' '}
              {deliveryConfigured ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold uppercase">
                  Active ({deliveryChannel})
                </span>
              ) : (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  Not configured yet
                </span>
              )}
            </span>
            {!deliveryConfigured && (
              <span className="text-stone-500 dark:text-stone-400">
                Add <code className="font-mono">RESEND_API_KEY</code> in server environment secrets for live inbox delivery.
              </span>
            )}
          </div>

          {alertLogs.length > 0 && (
            <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Recent Signup Alert Log
              </p>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {alertLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-lg bg-stone-50/70 dark:bg-[#101216] border border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                        {log.newUserName} ({log.newUserEmail})
                      </p>
                      <p className="text-stone-500 dark:text-stone-400">
                        {log.authProvider === 'google' ? 'Google' : 'Email'} signup &middot; To:{' '}
                        {log.recipientEmail} &middot;{' '}
                        {new Date(log.createdAt).toLocaleString()}
                      </p>
                      {log.errorMessage && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                          {log.errorMessage}
                        </p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold uppercase tracking-wide text-[10px] ${
                        log.deliveryStatus === 'sent'
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : log.deliveryStatus === 'disabled'
                          ? 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                          : log.deliveryStatus === 'failed'
                          ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {log.deliveryStatus.replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 6: SECURITY (CHANGE PASSWORD + TWO-FACTOR AUTHENTICATION) */}
      {activeSection === 'security' && (
      <div id="security" className="space-y-4">
      <section className="p-6 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <KeyRound className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-100">
                Change Password
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Update your account password.
              </p>
            </div>
          </div>

          {!passwordFormOpen && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setMessage('');
                setNewPassword('');
                setConfirmPassword('');
                setPasswordFormOpen(true);
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
            >
              Change Password
            </button>
          )}
        </div>

        {passwordFormOpen && (
          <form
            onSubmit={handleOpenOldPasswordConfirm}
            className="mt-5 pt-5 border-t border-stone-200 dark:border-stone-800 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                  New Password (8+ characters)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  required
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  required
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
              >
                Change Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasswordFormOpen(false);
                  setNewPassword('');
                  setConfirmPassword('');
                }}
                className="text-xs text-stone-500 hover:underline"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="p-6 rounded-none sm:rounded-xl border-x-0 border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55]" />
            <div>
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-100">
                Two-Factor Authentication (MFA)
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {user.mfaEnabled
                  ? 'Authenticator app protection is active on your account.'
                  : 'Add a 6-digit TOTP authenticator code step to sign-in.'}
              </p>
            </div>
          </div>

          {!user.mfaEnabled && !mfaSecret && (
            <button
              type="button"
              onClick={() => void handleStartMfaSetup()}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
            >
              Enable 2FA
            </button>
          )}
        </div>

        {!user.mfaEnabled && mfaSecret && (
          <form
            onSubmit={handleEnableMfa}
            className="mt-5 pt-5 border-t border-stone-200 dark:border-stone-800 space-y-4"
          >
            <div className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#101216] border border-stone-200 dark:border-stone-800 text-xs space-y-1.5">
              <p className="font-medium text-stone-900 dark:text-stone-200">
                Add this key to Google Authenticator, 1Password, or Authy:
              </p>
              <p className="font-mono text-sm font-semibold tracking-wider text-stone-950 dark:text-stone-50 select-all">
                {mfaSecret}
              </p>
              {mfaUri && (
                <a
                  href={mfaUri}
                  className="inline-block text-[#9a3412] dark:text-[#ea8c55] underline"
                >
                  Open in Authenticator App
                </a>
              )}
            </div>

            <div className="flex items-center gap-3">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                placeholder="6-digit code"
                required
                className="w-40 px-3.5 py-2 text-sm font-mono tracking-widest rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
              >
                Verify &amp; Activate
              </button>
              <button
                type="button"
                onClick={() => setMfaSecret('')}
                className="text-xs text-stone-500 hover:underline"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {user.mfaEnabled && (
          <form
            onSubmit={handleDisableMfa}
            className="mt-5 pt-5 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={mfaDisableCode}
              onChange={(e) => setMfaDisableCode(e.target.value.replace(/\D/g, ''))}
              placeholder="Current 6-digit code"
              required
              className="w-44 px-3.5 py-2 text-xs font-mono rounded-lg border border-stone-300 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
            />
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              Disable 2FA
            </button>
          </form>
        )}
      </section>
      </div>
      )}
        </main>

        {/* RIGHT STICKY SETTINGS SECTION MENU */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-4 bg-transparent">
          <nav aria-label="Settings sections" className="space-y-0.5">
            {settingsMenuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-left transition-colors ${
                    isActive
                      ? 'bg-stone-200/80 dark:bg-stone-800 text-stone-950 dark:text-stone-50'
                      : 'text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-200/60 dark:hover:bg-stone-800/70'
                  }`}
                >
                  <Icon
                    className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] shrink-0"
                    strokeWidth={2.25}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div
            role="separator"
            className="mx-2 border-t border-stone-200/90 dark:border-stone-800"
          />

          <div className="space-y-0.5">
            <Link
              href={getUserProfilePath(user)}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-200/60 dark:hover:bg-stone-800/70 transition-colors"
            >
              <User className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" strokeWidth={2.25} />
              <span>View Public Profile</span>
            </Link>

            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.push('/');
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <LogOut className="w-5 h-5 shrink-0" strokeWidth={2.25} />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>
      </div>

      {editorTarget && (
        <ImageEditorModal
          open={Boolean(editorTarget)}
          imageSrc={editorTarget.imageSrc}
          hideCaption
          onClose={closeImageEditor}
          onSave={handleSaveEditedMedia}
        />
      )}

      <Dialog
        open={oldPasswordModalOpen}
        onOpenChange={(nextOpen) => {
          setOldPasswordModalOpen(nextOpen);
          if (!nextOpen) {
            setCurrentPassword('');
            setOldPasswordError('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Current Password</DialogTitle>
            <DialogDescription>
              Enter your current password to save your new password.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmPasswordChange} className="space-y-4">
            {oldPasswordError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                {oldPasswordError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your old password"
                autoFocus
                required
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <DialogFooter>
              <button
                type="button"
                onClick={() => setOldPasswordModalOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={passwordBusy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
              >
                {passwordBusy ? 'Updating...' : 'Confirm & Change'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
