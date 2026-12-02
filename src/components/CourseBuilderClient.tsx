'use client';

import {
  ArrowLeft,
  BookOpen,
  Globe,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  Plus,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import InlinePostComposer, {
  type ComposerTopicPayload,
  type EmbeddedComposerValue,
} from '@/components/InlinePostComposer';
import SafeImage from '@/components/SafeImage';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  type PostVisibility,
  VALIDATION_LIMITS,
} from '@/lib/constants';
import { uploadImageToR2 } from '@/lib/sanitize';
import type { CourseLessonItem } from '@/lib/types';

type PostStatus = 'draft' | 'published';

interface DraftLesson {
  localId: string;
  title: string;
  description: string;
  topics: Array<ComposerTopicPayload & { localId: string }>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function CourseBuilderClient() {
  const router = useRouter();
  const { user, authLoading, apiFetch } = useApp();
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [status, setStatus] = useState<PostStatus>('published');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [coverImage, setCoverImage] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const [tags, setTags] = useState<string[]>([]);
  const [showTagInput, setShowTagInput] = useState(false);
  const [tagDraft, setTagDraft] = useState('');

  const [overview, setOverview] = useState<EmbeddedComposerValue>({
    bodyText: '',
    templateType: 'post',
    templateData: {},
  });

  const [lessons, setLessons] = useState<DraftLesson[]>([]);
  const [addingLesson, setAddingLesson] = useState(false);
  const [lessonName, setLessonName] = useState('');
  const [lessonDesc, setLessonDesc] = useState('');

  const [topicModalLessonId, setTopicModalLessonId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');

  const handleOverviewChange = useCallback((val: EmbeddedComposerValue) => {
    setOverview(val);
  }, []);

  if (authLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-10 w-64 rounded-lg bg-stone-200 dark:bg-stone-800 animate-pulse mb-6" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
          <div className="lg:col-span-5 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-10">
          <GraduationCap className="w-10 h-10 text-[#9a3412] dark:text-[#ea8c55] mx-auto mb-3" />
          <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50 mb-2">
            Sign in to publish a course
          </h1>
          <p className="text-sm text-stone-600 dark:text-stone-400 mb-6">
            Create structured courses with lessons and rich interactive topics.
          </p>
          <Link
            href="/auth?mode=login"
            className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  const handleAddTag = () => {
    const clean = tagDraft
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, VALIDATION_LIMITS.TAG_MAX_LENGTH);

    if (!clean) return;
    if (tags.includes(clean)) {
      setTagDraft('');
      return;
    }
    if (tags.length >= VALIDATION_LIMITS.TAG_MAX_COUNT) {
      setError(`You can attach up to ${VALIDATION_LIMITS.TAG_MAX_COUNT} tags.`);
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagDraft('');
    setError('');
  };

  const handleCoverUpload = async (file: File) => {
    setError('');
    setUploadingCover(true);
    try {
      const url = await uploadImageToR2(file, 'covers', apiFetch, { maxWidth: 1600 });
      setCoverImage(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload course cover.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAddLesson = () => {
    const trimmedName = lessonName.trim();
    if (!trimmedName) {
      setError('Please enter a lesson name.');
      return;
    }
    setLessons((prev) => [
      ...prev,
      {
        localId: `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmedName,
        description: lessonDesc.trim(),
        topics: [],
      },
    ]);
    setLessonName('');
    setLessonDesc('');
    setAddingLesson(false);
    setError('');
  };

  const handleAddTopicToLesson = (topic: ComposerTopicPayload) => {
    if (!topicModalLessonId) return;
    setLessons((prev) =>
      prev.map((lesson) =>
        lesson.localId === topicModalLessonId
          ? {
              ...lesson,
              topics: [
                ...lesson.topics,
                {
                  ...topic,
                  localId: `topic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                },
              ],
            }
          : lesson
      )
    );
    setTopicModalLessonId(null);
  };

  const handleRemoveLesson = (localId: string) => {
    setLessons((prev) => prev.filter((l) => l.localId !== localId));
  };

  const handleRemoveTopic = (lessonId: string, topicLocalId: string) => {
    setLessons((prev) =>
      prev.map((l) =>
        l.localId === lessonId
          ? { ...l, topics: l.topics.filter((t) => t.localId !== topicLocalId) }
          : l
      )
    );
  };

  const handlePublish = async (overrideStatus?: PostStatus) => {
    setError('');
    if (!user.emailVerified) {
      setError('Please verify your email in Settings before publishing a course.');
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setError('Please enter a course title (at least 3 characters).');
      return;
    }

    const finalStatus = overrideStatus ?? status;
    const summaryText =
      overview.bodyText.trim() ||
      subtitle.trim() ||
      `Structured course with ${lessons.length} ${lessons.length === 1 ? 'lesson' : 'lessons'}.`;
    const contentHtml = `<p>${escapeHtml(summaryText).replace(/\n/g, '<br />')}</p>`;

    const courseLessonsPayload: CourseLessonItem[] = lessons.map((lesson, lIdx) => ({
      title: lesson.title,
      description: lesson.description,
      position: lIdx,
      topics: lesson.topics.map((t, tIdx) => ({
        title: t.title,
        contentHtml: t.contentHtml,
        templateType: t.templateType,
        templateData: t.templateData,
        position: tIdx,
      })),
    }));

    setPublishing(true);
    try {
      const res = await apiFetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          subtitle: subtitle.trim(),
          contentHtml,
          coverImage: coverImage.trim(),
          tags,
          status: finalStatus,
          visibility,
          type: 'course',
          templateType: 'course',
          templateData: {
            courseOverview: {
              bodyText: overview.bodyText.trim(),
              templateType: overview.templateType,
              templateData: overview.templateData,
            },
          },
          courseLessons: courseLessonsPayload,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        post?: { id: number; slug?: string };
        error?: string;
      };

      if (!res.ok || !data.post) {
        setError(data.error || 'Unable to publish course.');
        return;
      }

      router.push(
        finalStatus === 'published'
          ? `/course/${data.post.slug || data.post.id}`
          : '/profile?tab=drafts'
      );
      router.refresh();
    } catch {
      setError('Network error while publishing course.');
    } finally {
      setPublishing(false);
    }
  };

  const activeTopicLesson = lessons.find((l) => l.localId === topicModalLessonId) ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 mb-6 border-b border-stone-200/80 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label="Back to feed"
            className="w-9 h-9 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] inline-flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-stone-950 dark:text-stone-50 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55]" />
              <span>Publish Course</span>
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
              Build your course overview, lessons, and rich interactive topics
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handlePublish('draft')}
            className="px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handlePublish()}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
          >
            {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {publishing
                ? 'Saving...'
                : status === 'draft'
                  ? 'Save Course Draft'
                  : 'Publish Course'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-5 p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs sm:text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Course Details + Embedded Share Post Box (without course template) */}
        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 space-y-4 shadow-2xs">
            <div>
              <label
                htmlFor="course-title"
                className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1.5"
              >
                Course Title *
              </label>
              <input
                id="course-title"
                type="text"
                value={title}
                maxLength={VALIDATION_LIMITS.TITLE_MAX}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Modern Full-Stack Web Engineering"
                className="w-full px-3.5 py-2.5 text-base font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-950 dark:text-stone-50 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <div>
              <label
                htmlFor="course-subtitle"
                className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1.5"
              >
                Subtitle
              </label>
              <input
                id="course-subtitle"
                type="text"
                value={subtitle}
                maxLength={VALIDATION_LIMITS.SUBTITLE_MAX}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="What learners will master in this course..."
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="course-status" className="text-stone-600 dark:text-stone-400">
                  Status
                </Label>
                <Select
                  value={status}
                  onValueChange={(val) => setStatus(val as PostStatus)}
                >
                  <SelectTrigger
                    id="course-status"
                    className="w-full h-9 text-sm bg-stone-50 dark:bg-[#101216]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="published">Published</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label
                  htmlFor="course-visibility"
                  className="block text-xs font-semibold text-stone-600 dark:text-stone-400 mb-1.5"
                >
                  Audience
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'public', label: 'Public', icon: Globe },
                      { id: 'only_me', label: 'Only me', icon: Lock },
                      { id: 'specific', label: 'Specific', icon: UserCheck },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = visibility === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisibility(opt.id)}
                        className={`inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg text-xs font-semibold border transition-colors ${
                          active
                            ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Cover Image + Tags */}
            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTagInput((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                    <span>Tags</span>
                  </button>

                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                    <span>{uploadingCover ? 'Uploading...' : 'Cover Image'}</span>
                  </button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleCoverUpload(file);
                      e.target.value = '';
                    }}
                  />
                </div>
                <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {tags.length}/{VALIDATION_LIMITS.TAG_MAX_COUNT} tags
                </span>
              </div>

              {showTagInput && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Add a tag (e.g. react, design, sql)"
                    className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216]"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950"
                  >
                    Add
                  </button>
                </div>
              )}

              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-200"
                    >
                      <Tag className="w-3 h-3 text-[#9a3412] dark:text-[#ea8c55]" />
                      <span>#{tag}</span>
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        className="text-stone-400 hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {coverImage && (
                <div className="relative aspect-[16/6] rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800">
                  <SafeImage
                    src={coverImage}
                    alt="Course cover"
                    fallbackLabel="Course cover"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setCoverImage('')}
                    aria-label="Remove course cover"
                    className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/65 hover:bg-black/85 text-white inline-flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Embedded Main Share Post Box WITHOUT Course Template */}
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 px-1">
              Course Introduction &amp; Rich Media (All Templates Except Course)
            </h2>
            <InlinePostComposer
              mode="embedded"
              hideCourseTemplate
              defaultExpanded
              onEmbeddedChange={handleOverviewChange}
            />
          </div>
        </div>

        {/* RIGHT COLUMN: Lessons & Topics Builder */}
        <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-16">
          <section className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>Lessons ({lessons.length})</span>
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Organize lessons and add multi-template topics inside each
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddingLesson(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Lesson</span>
              </button>
            </div>

            {/* Add Lesson Form */}
            {addingLesson && (
              <div className="rounded-xl border border-[#9a3412]/30 dark:border-[#ea8c55]/40 bg-stone-50/90 dark:bg-[#101216] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    New Lesson
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingLesson(false);
                      setLessonName('');
                      setLessonDesc('');
                    }}
                    className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={lessonName}
                  onChange={(e) => setLessonName(e.target.value)}
                  placeholder="Lesson name (e.g. Week 1: Architecture Basics)"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
                />
                <textarea
                  value={lessonDesc}
                  onChange={(e) => setLessonDesc(e.target.value)}
                  rows={2}
                  placeholder="Small description of this lesson..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingLesson(false);
                      setLessonName('');
                      setLessonDesc('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddLesson}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950"
                  >
                    Save Lesson
                  </button>
                </div>
              </div>
            )}

            {/* Lessons List */}
            {lessons.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-6 text-center space-y-2">
                <Layers className="w-7 h-7 text-stone-400 mx-auto" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                  No lessons yet
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Click &ldquo;Add Lesson&rdquo; above to start building your course curriculum.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {lessons.map((lesson, lIdx) => (
                  <div
                    key={lesson.localId}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-stone-950 dark:text-stone-50">
                          Lesson {lIdx + 1}: {lesson.title}
                        </p>
                        {lesson.description && (
                          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                            {lesson.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveLesson(lesson.localId)}
                        aria-label={`Remove ${lesson.title}`}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Topics inside this lesson */}
                    {lesson.topics.length > 0 && (
                      <div className="space-y-1.5 pl-2 border-l-2 border-[#9a3412]/30 dark:border-[#ea8c55]/40">
                        {lesson.topics.map((topic, tIdx) => (
                          <div
                            key={topic.localId}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-stone-800 dark:text-stone-100 truncate">
                                {lIdx + 1}.{tIdx + 1} {topic.title}
                              </p>
                              <p className="text-[11px] text-stone-500 capitalize">
                                Template: {topic.templateType}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveTopic(lesson.localId, topic.localId)
                              }
                              aria-label={`Remove topic ${topic.title}`}
                              className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setTopicModalLessonId(lesson.localId)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-dashed border-[#9a3412]/50 dark:border-[#ea8c55]/50 text-[#9a3412] dark:text-[#ea8c55] hover:bg-[#9a3412]/5 dark:hover:bg-[#ea8c55]/10 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Topic</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Add Topic Dialog with FULL Post Share Box (All Templates) */}
      <Dialog
        open={Boolean(activeTopicLesson)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setTopicModalLessonId(null);
        }}
      >
        <DialogContent
          aria-label={
            activeTopicLesson ? `Add topic to ${activeTopicLesson.title}` : 'Add topic'
          }
          className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-[#f0f2f5] dark:bg-[#0d0f14] p-4 sm:p-5"
        >
          <DialogHeader>
            <DialogDescription className="text-xs font-semibold uppercase tracking-wider text-[#9a3412] dark:text-[#ea8c55]">
              Add Topic to Lesson
            </DialogDescription>
            <DialogTitle className="truncate">
              {activeTopicLesson?.title}
            </DialogTitle>
          </DialogHeader>

          {activeTopicLesson && (
            <InlinePostComposer
              mode="topic"
              hideCourseTemplate={false}
              defaultExpanded
              onSubmitTopic={handleAddTopicToLesson}
              onCancelTopic={() => setTopicModalLessonId(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
