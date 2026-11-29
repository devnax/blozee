'use client';

import {
  CheckCircle2,
  Loader2,
  Send,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface JobApplicationRow {
  id: number;
  fullName: string;
  email: string;
  portfolioUrl: string;
  resumeUrl: string;
  coverNote: string;
  status: string;
  createdAt: string;
}

interface JobApplicationDialogProps {
  open: boolean;
  postId: number;
  jobTitle: string;
  company?: string;
  isAuthor?: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}

export default function JobApplicationDialog({
  open,
  postId,
  jobTitle,
  company,
  isAuthor = false,
  onClose,
  onSubmitted,
}: JobApplicationDialogProps) {
  const { user, apiFetch } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [coverNote, setCoverNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const [applications, setApplications] = useState<JobApplicationRow[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSubmitted(false);
    if (user) {
      setFullName((prev) => prev || user.displayName || '');
      setEmail((prev) => prev || user.email || '');
      setPortfolioUrl(
        (prev) =>
          prev || user.websiteUrl || user.linkedinUrl || user.githubUrl || ''
      );
    }

    if (isAuthor) {
      setLoadingApps(true);
      void apiFetch(`/api/jobs/${postId}/apply`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { applications?: JobApplicationRow[] } | null) => {
          if (data?.applications) setApplications(data.applications);
        })
        .catch(() => {})
        .finally(() => setLoadingApps(false));
    }
  }, [apiFetch, isAuthor, open, postId, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/jobs/${postId}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          portfolioUrl,
          coverNote,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Unable to submit application.');
        return;
      }
      setSubmitted(true);
      onSubmitted?.();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            {isAuthor ? 'Job Applications' : `Apply for ${jobTitle}`}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {isAuthor
              ? `Submitted candidates for ${jobTitle}${company ? ` at ${company}` : ''}.`
              : `${company ? `${company} · ` : ''}Submit your details below to apply.`}
          </DialogDescription>
        </DialogHeader>

        {isAuthor ? (
          loadingApps ? (
            <div className="py-8 flex items-center justify-center text-stone-500 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading applications...
            </div>
          ) : applications.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Users className="w-8 h-8 text-stone-400 mx-auto" />
              <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                No applications yet
              </p>
              <p className="text-xs text-stone-500">
                Candidate submissions will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {applications.map((app) => (
                <div
                  key={app.id}
                  className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-stone-950 dark:text-stone-50">
                      {app.fullName}
                    </p>
                    <span className="text-[11px] text-stone-500">
                      {new Date(app.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    {app.email}
                  </p>
                  {app.portfolioUrl && (
                    <a
                      href={app.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline break-all"
                    >
                      {app.portfolioUrl}
                    </a>
                  )}
                  {app.coverNote && (
                    <p className="text-xs text-stone-700 dark:text-stone-300 pt-1 whitespace-pre-wrap">
                      {app.coverNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )
        ) : submitted ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                Application submitted
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Your application for {jobTitle} has been sent.
              </p>
            </div>
            <Button type="button" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {error && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Portfolio / LinkedIn / GitHub URL
              </label>
              <input
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Why you&apos;re a great fit
              </label>
              <textarea
                rows={4}
                value={coverNote}
                onChange={(e) => setCoverNote(e.target.value)}
                placeholder="Share a brief note about your experience and relevant work..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Submit Application
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
