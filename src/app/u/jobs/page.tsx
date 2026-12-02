'use client';

import {
  ArrowUpRight,
  Briefcase,
  Building2,
  FileText,
  Globe,
  MapPin,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import TrendingWritersSidebar from '@/components/TrendingWritersSidebar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatRelativeTime } from '@/lib/sanitize';
import type { UserJobApplicationItem } from '@/lib/types';

export default function UserAppliedJobsPage() {
  const { user, authLoading, apiFetch } = useApp();
  const [applications, setApplications] = useState<UserJobApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadJobs = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/posts?appliedJobs=1');
      if (res.ok) {
        const data = (await res.json()) as {
          applications?: UserJobApplicationItem[];
        };
        setApplications(data.applications ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    if (!authLoading) {
      void loadJobs();
    }
  }, [authLoading, loadJobs]);

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        <main className="flex-1 min-w-0 w-full space-y-4">
          <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-5 py-4 flex items-center justify-between gap-3 flex-wrap shadow-2xs">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                <Briefcase className="w-5 h-5" />
              </span>
              <div>
                <h1 className="font-display text-xl font-bold text-stone-950 dark:text-stone-50">
                  My Applied Jobs
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Track every job application you submitted.
                </p>
              </div>
            </div>

            <Button asChild size="xs" variant="outline">
              <Link href="/jobs">Browse All Jobs</Link>
            </Button>
          </div>

          {!authLoading && !user ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-3 shadow-2xs">
              <Briefcase className="w-9 h-9 text-stone-400 mx-auto" />
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Sign in to view your submitted job applications.
              </p>
              <Button asChild size="sm">
                <Link href="/auth?mode=login">Sign In</Link>
              </Button>
            </div>
          ) : loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-xl bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : applications.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-14 px-6 text-center space-y-3 shadow-2xs">
              <Briefcase className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                No job applications yet
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                Explore open roles on the Jobs board and apply directly with one click.
              </p>
              <Button asChild size="sm">
                <Link href="/jobs">Browse Jobs</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {applications.map((app) => {
                const jobTitle =
                  app.post.templateData?.job?.jobTitle?.trim() ||
                  app.post.title ||
                  'Job Opportunity';
                const company =
                  app.post.templateData?.job?.company?.trim() ||
                  app.post.authorName ||
                  'Company';
                const location =
                  app.post.templateData?.job?.location?.trim() ||
                  app.post.templateData?.job?.workMode ||
                  '';
                const postSlug = app.post.slug || String(app.post.id);

                return (
                <div
                  key={app.id}
                  className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 space-y-3 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0 space-y-1">
                      <Link
                        href={`/post/${postSlug}`}
                        className="text-base font-bold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] inline-flex items-center gap-1"
                      >
                        <span>{jobTitle}</span>
                        <ArrowUpRight className="w-4 h-4 shrink-0" />
                      </Link>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-stone-500 dark:text-stone-400">
                        <span className="inline-flex items-center gap-1 font-medium text-stone-700 dark:text-stone-300">
                          <Building2 className="w-3.5 h-3.5" />
                          {company}
                        </span>
                        {location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {location}
                          </span>
                        )}
                        <span>Applied {formatRelativeTime(app.createdAt)}</span>
                      </div>
                    </div>

                    <Badge variant="outline" className="capitalize">
                      {app.status}
                    </Badge>
                  </div>

                  {app.coverNote && (
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 bg-stone-50/70 dark:bg-[#0d0f14]/60 rounded-lg p-3 line-clamp-3">
                      {app.coverNote}
                    </p>
                  )}

                  {(app.portfolioUrl || app.resumeUrl) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {app.portfolioUrl && (
                        <a
                          href={app.portfolioUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#9a3412] dark:text-[#ea8c55] hover:underline font-medium"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Portfolio</span>
                        </a>
                      )}
                      {app.resumeUrl && (
                        <a
                          href={app.resumeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#9a3412] dark:text-[#ea8c55] hover:underline font-medium"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Resume</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </main>

        <TrendingWritersSidebar />
      </div>
    </div>
  );
}
