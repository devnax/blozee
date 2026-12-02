'use client';

import {
  Award,
  BarChart2,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  Laptop,
  ListCollapse,
  Loader2,
  Mail,
  MapPin,
  Music,
  Pencil,
  PieChart,
  Plus,
  Quote,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import AmbientMediaFrame from '@/components/AmbientMediaFrame';
import EditorialVideoPlayer from '@/components/EditorialVideoPlayer';
import ImagePlayerModal, { type ImagePlayerItem } from '@/components/ImagePlayerModal';
import JobApplicationDialog from '@/components/JobApplicationDialog';
import SafeImage from '@/components/SafeImage';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import type { PostTemplateType, PostType } from '@/lib/constants';
import { markdownToHtml } from '@/lib/markdown';
import { normalizeExternalHref } from '@/lib/sanitize';
import type {
  CourseLessonItem,
  PollVoteSummary,
  PostChartData,
  PostComparisonItem,
  PostMediaItem,
  PostMediaLayout,
  PostQaItem,
  PostQuizData,
  PostTemplateData,
  ProductItem,
} from '@/lib/types';

interface PostTemplateRendererProps {
  postId: number;
  postSlug?: string;
  postType?: PostType;
  templateType?: PostTemplateType;
  templateData?: PostTemplateData;
  courseLessons?: CourseLessonItem[];
  pollResults?: PollVoteSummary | null;
  compact?: boolean;
  interactive?: boolean;
  isAuthor?: boolean;
  jobAppliedByMe?: boolean;
  enrolledByMe?: boolean;
  enrollmentsCount?: number;
  onPollVoted?: (nextSummary: PollVoteSummary) => void;
}

const CHART_COLORS = [
  '#9a3412',
  '#ea8c55',
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#4f46e5',
  '#65a30d',
];

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function hasRenderableTemplateContent(
  templateType?: PostTemplateType,
  templateData?: PostTemplateData,
  courseLessons?: CourseLessonItem[],
  postType?: PostType
): boolean {
  if (!templateData && (!courseLessons || courseLessons.length === 0)) return false;
  const data = templateData ?? {};

  if (templateType === 'carousel' && (data.slides?.length ?? 0) > 0) return true;
  if (templateType === 'gallery' && (data.images?.length ?? 0) > 0) return true;
  if (templateType === 'quote' && Boolean(data.quoteText)) return true;
  if ((postType === 'product' || templateType === 'product') && (data.products?.length ?? 0) > 0) return true;
  if ((postType === 'job' || templateType === 'jobs') && Boolean(data.job?.jobTitle)) return true;
  if (
    (postType === 'course' || templateType === 'course') &&
    ((courseLessons?.length ?? 0) > 0 ||
      Boolean(data.courseOverview?.bodyText) ||
      hasRenderableTemplateContent(
        data.courseOverview?.templateType,
        data.courseOverview?.templateData
      ))
  ) {
    return true;
  }

  return Boolean(
    (data.media?.length ?? 0) > 0 ||
      Boolean(data.audio?.url) ||
      (data.audios?.length ?? 0) > 0 ||
      (data.documents?.length ?? 0) > 0 ||
      (data.pollOptions?.length ?? 0) >= 2 ||
      (data.chart && data.chart.labels.length > 0 && data.chart.values.length > 0) ||
      (data.quiz && data.quiz.questions.length > 0) ||
      (data.qaItems?.length ?? 0) > 0 ||
      (data.comparison?.length ?? 0) >= 2 ||
      (data.products?.length ?? 0) > 0 ||
      Boolean(data.job?.jobTitle)
  );
}

function ChartBlock({ chart }: { chart: PostChartData }) {
  const entries = chart.labels.map((label, idx) => ({
    label,
    value: Number(chart.values[idx] ?? 0),
  }));
  const maxVal = Math.max(...entries.map((d) => Math.abs(d.value)), 1);
  const totalVal = entries.reduce((sum, d) => sum + Math.max(0, d.value), 0);

  if (chart.chartType === 'bar') {
    return (
      <div className="bg-transparent space-y-2">
        {chart.title && (
          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            {chart.title}
          </p>
        )}
        <div className="space-y-2">
          {entries.map((item, idx) => {
            const pct = Math.max(2, Math.round((Math.max(0, item.value) / maxVal) * 100));
            const color = CHART_COLORS[idx % CHART_COLORS.length];
            return (
              <div key={`${item.label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-stone-800 dark:text-stone-200 truncate pr-2">
                    {item.label}
                  </span>
                  <span className="font-semibold tabular-nums text-stone-600 dark:text-stone-300">
                    {item.value.toLocaleString()}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-md bg-stone-200/80 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full rounded-md transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (chart.chartType === 'line') {
    const width = 480;
    const height = 180;
    const padX = 28;
    const padY = 20;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    const stepX = entries.length > 1 ? usableW / (entries.length - 1) : 0;
    const points = entries.map((item, idx) => {
      const x = entries.length > 1 ? padX + idx * stepX : width / 2;
      const y = height - padY - (Math.max(0, item.value) / maxVal) * usableH;
      return { x, y, label: item.label, value: item.value };
    });
    const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');

    return (
      <div className="bg-transparent space-y-2">
        {chart.title && (
          <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
            {chart.title}
          </p>
        )}
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height + 24}`}
            className="w-full h-44 text-stone-500 dark:text-stone-400"
            role="img"
            aria-label={chart.title || 'Line chart'}
          >
            {[0, 0.5, 1].map((t) => {
              const y = height - padY - t * usableH;
              return (
                <line
                  key={t}
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeDasharray="3 3"
                />
              );
            })}
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="#9a3412"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePoints}
              />
            )}
            {points.map((p, idx) => (
              <g key={`${p.label}-${idx}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4.5"
                  fill="#ea8c55"
                  stroke="#9a3412"
                  strokeWidth="2"
                />
                <text
                  x={p.x}
                  y={p.y - 9}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                >
                  {p.value}
                </text>
                <text
                  x={p.x}
                  y={height + 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="currentColor"
                >
                  {p.label.slice(0, 10)}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>
    );
  }

  // Pie / Doughnut
  const radius = 64;
  const cx = 80;
  const cy = 80;
  const circumference = 2 * Math.PI * radius;
  const segments = entries.reduce<
    Array<{
      label: string;
      value: number;
      pct: number;
      color: string;
      dashArray: string;
      dashOffset: number;
    }>
  >((acc, item, idx) => {
    const val = Math.max(0, item.value);
    const frac = totalVal > 0 ? val / totalVal : 0;
    const len = frac * circumference;
    const prevSum = acc.reduce((sum, s) => sum + (totalVal > 0 ? (s.value / totalVal) * circumference : 0), 0);
    acc.push({
      label: item.label,
      value: val,
      pct: Math.round(frac * 100),
      color: CHART_COLORS[idx % CHART_COLORS.length],
      dashArray: `${len} ${Math.max(0, circumference - len)}`,
      dashOffset: -prevSum,
    });
    return acc;
  }, []);

  return (
    <div className="bg-transparent space-y-2">
      {chart.title && (
        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
          {chart.title}
        </p>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <svg
          viewBox="0 0 160 160"
          className="w-36 h-36 shrink-0 -rotate-90"
          role="img"
          aria-label={chart.title || 'Distribution chart'}
        >
          {segments.map((seg, idx) => (
            <circle
              key={`${seg.label}-${idx}`}
              cx={cx}
              cy={cy}
              r={chart.chartType === 'doughnut' ? radius : radius / 2}
              fill="transparent"
              stroke={seg.color}
              strokeWidth={chart.chartType === 'doughnut' ? 24 : radius}
              strokeDasharray={
                chart.chartType === 'doughnut'
                  ? seg.dashArray
                  : `${(totalVal > 0 ? seg.value / totalVal : 0) * (2 * Math.PI * (radius / 2))} ${2 * Math.PI * (radius / 2)}`
              }
              strokeDashoffset={
                chart.chartType === 'doughnut'
                  ? seg.dashOffset
                  : seg.dashOffset / 2
              }
            />
          ))}
        </svg>

        <div className="flex-1 w-full space-y-1.5">
          {segments.map((seg, idx) => (
            <div
              key={`${seg.label}-${idx}`}
              className="flex items-center justify-between gap-2 text-xs"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-stone-800 dark:text-stone-200 truncate">
                  {seg.label}
                </span>
              </span>
              <span className="font-semibold tabular-nums text-stone-600 dark:text-stone-300 shrink-0">
                {seg.value.toLocaleString()} ({seg.pct}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function QuizBlock({
  quiz,
  interactive,
}: {
  quiz: PostQuizData;
  interactive: boolean;
}) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedMap, setSelectedMap] = useState<Record<number, number[]>>({});
  const [submitted, setSubmitted] = useState(false);
  const [showReview, setShowReview] = useState(false);

  const total = quiz.questions.length;
  if (total === 0) return null;

  const safeIdx = Math.min(currentIdx, total - 1);
  const currentQ = quiz.questions[safeIdx];
  const currentMode = currentQ.mode ?? quiz.mode ?? 'single';
  const currentPicked = selectedMap[safeIdx] ?? [];

  const toggleAnswer = (qIdx: number, optIdx: number, mode: 'single' | 'multiple') => {
    if (!interactive || submitted) return;
    setSelectedMap((prev) => {
      const current = prev[qIdx] ?? [];
      if (mode === 'single') {
        return { ...prev, [qIdx]: [optIdx] };
      }
      const next = current.includes(optIdx)
        ? current.filter((i) => i !== optIdx)
        : [...current, optIdx].sort((a, b) => a - b);
      return { ...prev, [qIdx]: next };
    });
  };

  const correctCount = quiz.questions.filter((q, qIdx) => {
    const picked = [...(selectedMap[qIdx] ?? [])].sort((a, b) => a - b);
    const expected = [...q.correctIndices].sort((a, b) => a - b);
    return (
      picked.length === expected.length &&
      picked.every((val, i) => val === expected[i])
    );
  }).length;

  return (
    <div className="bg-transparent space-y-2.5">
      {submitted ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 py-1">
            <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
              Score: {correctCount} / {total} correct ({Math.round((correctCount / total) * 100)}%)
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowReview((v) => !v);
                }}
              >
                {showReview ? 'Hide Questions' : 'View Questions'}
              </Button>
              {interactive && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSubmitted(false);
                    setShowReview(false);
                    setSelectedMap({});
                    setCurrentIdx(0);
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </Button>
              )}
            </div>
          </div>

          {showReview && (
            <div className="space-y-2.5 pt-1">
              {quiz.questions.map((q, qIdx) => {
                const picked = selectedMap[qIdx] ?? [];
                const qMode = q.mode ?? quiz.mode ?? 'single';
                return (
                  <div key={qIdx} className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {qIdx + 1}. {q.question}
                      </p>
                      <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 shrink-0">
                        {qMode === 'multiple' ? 'Multiple choice' : 'Single choice'}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {q.options.map((opt, optIdx) => {
                        const isPicked = picked.includes(optIdx);
                        const isCorrect = q.correctIndices.includes(optIdx);
                        let toneClass =
                          'border-stone-200 dark:border-stone-800 bg-transparent';
                        if (isCorrect) {
                          toneClass =
                            'border-emerald-500/70 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200';
                        } else if (isPicked && !isCorrect) {
                          toneClass =
                            'border-red-400/80 bg-red-500/10 text-red-900 dark:text-red-200';
                        }
                        return (
                          <div
                            key={`${qIdx}-${optIdx}`}
                            className={`px-3 py-1.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${toneClass}`}
                          >
                            <span className="truncate">{opt}</span>
                            {isCorrect && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                            {isPicked && !isCorrect && (
                              <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                {safeIdx + 1}. {currentQ.question}
              </p>
              <div className="flex items-center gap-2 shrink-0 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                <span>
                  {currentMode === 'multiple' ? 'Multiple choice' : 'Single choice'}
                </span>
                {total > 1 && (
                  <span className="tabular-nums">
                    · {safeIdx + 1}/{total}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              {currentQ.options.map((opt, optIdx) => {
                const isPicked = currentPicked.includes(optIdx);
                const toneClass = isPicked
                  ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
                  : 'border-stone-200 dark:border-stone-800 bg-transparent hover:border-stone-300 dark:hover:border-stone-700';

                return (
                  <button
                    key={`${safeIdx}-${optIdx}`}
                    type="button"
                    disabled={!interactive}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleAnswer(safeIdx, optIdx, currentMode);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs sm:text-sm flex items-center gap-2 transition-colors ${toneClass}`}
                  >
                    <span
                      className={`w-4 h-4 shrink-0 inline-flex items-center justify-center border ${
                        currentMode === 'single' ? 'rounded-full' : 'rounded'
                      } ${
                        isPicked
                          ? 'border-[#9a3412] bg-[#9a3412] dark:border-[#ea8c55] dark:bg-[#ea8c55] text-white dark:text-stone-950'
                          : 'border-stone-400 dark:border-stone-600'
                      }`}
                    >
                      {isPicked && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="truncate">{opt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {interactive && (
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={safeIdx === 0}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCurrentIdx((prev) => Math.max(0, prev - 1));
                }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </Button>

              {safeIdx < total - 1 ? (
                <Button
                  type="button"
                  size="xs"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setCurrentIdx((prev) => Math.min(total - 1, prev + 1));
                  }}
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="xs"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSubmitted(true);
                  }}
                >
                  Finish
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function QaAccordionBlock({ items }: { items: PostQaItem[] }) {
  return (
    <Accordion type="single" collapsible defaultValue="qa-0" className="space-y-2 bg-transparent">
      {items.map((item, idx) => (
        <AccordionItem key={`${item.question}-${idx}`} value={`qa-${idx}`}>
          <AccordionTrigger
            onClick={(e) => e.stopPropagation()}
          >
            {item.question}
          </AccordionTrigger>
          <AccordionContent>{item.answer}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

export function ComparisonBlock({
  items,
  onExpandImage,
}: {
  items: PostComparisonItem[];
  onExpandImage?: (
    url: string,
    caption: string,
    list?: ImagePlayerItem[],
    index?: number
  ) => void;
}) {
  const [sliderPos, setSliderPos] = useState(50);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const updateSliderFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(0, Math.min(100, pct)));
  };

  if (items.length === 2) {
    return (
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Before and after comparison"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(sliderPos)}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setSliderPos((p) => Math.max(0, p - 4));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            setSliderPos((p) => Math.min(100, p + 4));
          }
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          updateSliderFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          updateSliderFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (!dragging) return;
          setDragging(false);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore capture release errors
          }
        }}
        onPointerCancel={() => setDragging(false)}
        className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-transparent select-none touch-none cursor-ew-resize"
      >
        <SafeImage
          src={items[1].imageUrl}
          alt={items[1].label || 'After'}
          fallbackLabel={items[1].label || 'After'}
          className="w-full h-full object-cover pointer-events-none"
        />
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
        >
          <SafeImage
            src={items[0].imageUrl}
            alt={items[0].label || 'Before'}
            fallbackLabel={items[0].label || 'Before'}
            className="w-full h-full object-cover"
          />
        </div>

        {/* Vertical divider + centered draggable circular handle */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 -translate-x-1/2 flex flex-col items-center pointer-events-none"
          style={{ left: `${sliderPos}%` }}
        >
          <div className="flex-1 w-0.5 bg-white shadow-[0_0_6px_rgba(0,0,0,0.45)]" />
          <div className="w-8 h-8 rounded-full bg-white text-stone-900 shadow-lg border border-stone-200 flex items-center justify-center shrink-0">
            <ChevronLeft className="w-3.5 h-3.5 -mr-0.5" />
            <ChevronRight className="w-3.5 h-3.5 -ml-0.5" />
          </div>
          <div className="flex-1 w-0.5 bg-white shadow-[0_0_6px_rgba(0,0,0,0.45)]" />
        </div>

        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/65 text-white text-[11px] font-semibold pointer-events-none">
          {items[0].label || 'Before'}
        </span>
        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/65 text-white text-[11px] font-semibold pointer-events-none">
          {items[1].label || 'After'}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`grid gap-2.5 bg-transparent ${
        items.length === 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
      }`}
    >
      {items.map((item, idx) => {
        const comparisonImages = items.map((c, cIdx) => ({
          url: c.imageUrl,
          caption: c.label || `Option ${cIdx + 1}`,
        }));
        return (
        <button
          key={`${item.imageUrl}-${idx}`}
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onExpandImage?.(
              item.imageUrl,
              item.label || `Option ${idx + 1}`,
              comparisonImages,
              idx
            );
          }}
          className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-transparent text-left"
        >
          <SafeImage
            src={item.imageUrl}
            alt={item.label || `Comparison ${idx + 1}`}
            fallbackLabel={item.label || `Item ${idx + 1}`}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
          />
          {item.label && (
            <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-semibold">
              {item.label}
            </span>
          )}
        </button>
        );
      })}
    </div>
  );
}

export function ProductCarouselBlock({
  products,
  compact,
  interactive,
  onExpandImage,
  onEditProduct,
  onDeleteProduct,
  onAddProduct,
}: {
  products: ProductItem[];
  compact: boolean;
  interactive: boolean;
  onExpandImage?: (
    url: string,
    caption?: string,
    list?: ImagePlayerItem[],
    index?: number
  ) => void;
  onEditProduct?: (idx: number) => void;
  onDeleteProduct?: (idx: number) => void;
  onAddProduct?: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = () => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [products.length, Boolean(onAddProduct)]);

  if (products.length === 0) {
    if (!onAddProduct) return null;
    return (
      <button
        type="button"
        onClick={onAddProduct}
        aria-label="Add product"
        title="Add product"
        className="w-32 h-32 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-transparent hover:border-[#9a3412] dark:hover:border-[#ea8c55] text-stone-400 hover:text-[#9a3412] dark:hover:text-[#ea8c55] inline-flex items-center justify-center transition-colors"
      >
        <Plus className="w-6 h-6" />
      </button>
    );
  }

  const isSingle = products.length === 1 && !onAddProduct;

  const scrollByCard = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  return (
    <div className={`relative group ${compact ? '' : 'mx-5 mb-4'}`}>
      <div
        ref={scrollRef}
        onScroll={updateScrollButtons}
        className={`flex overflow-x-auto scroll-smooth snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          isSingle ? '' : 'gap-3'
        }`}
      >
        {products.map((item, i) => {
          const safeLink = item.productUrl
            ? normalizeExternalHref(item.productUrl)
            : null;
          return (
            <div
              key={`${item.title}-${i}`}
              className={`rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-sm ${
                isSingle
                  ? 'w-full'
                  : 'w-[78%] sm:w-[252px] shrink-0 snap-start'
              }`}
            >
              <div
                className={`relative w-full bg-stone-100 dark:bg-stone-900 overflow-hidden ${
                  isSingle ? 'aspect-[16/9]' : 'aspect-square'
                }`}
              >
                {item.imageUrl ? (
                  <button
                    type="button"
                    disabled={!interactive || (!onExpandImage && !onEditProduct)}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (onEditProduct) {
                        onEditProduct(i);
                      } else {
                        const prodImages = products
                          .filter((p) => Boolean(p.imageUrl))
                          .map((p) => ({ url: p.imageUrl, caption: p.title }));
                        const foundIdx = prodImages.findIndex(
                          (p) => p.url === item.imageUrl && p.caption === item.title
                        );
                        onExpandImage?.(
                          item.imageUrl,
                          item.title,
                          prodImages,
                          foundIdx >= 0 ? foundIdx : 0
                        );
                      }
                    }}
                    className="w-full h-full block text-left group/img"
                  >
                    <SafeImage
                      src={item.imageUrl}
                      alt={item.title}
                      fallbackLabel={item.title}
                      className="w-full h-full object-cover group-hover/img:scale-[1.03] transition-transform duration-300"
                    />
                  </button>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-stone-400">
                    <ShoppingBag className="w-10 h-10" />
                  </div>
                )}

                {(onEditProduct || onDeleteProduct) && (
                  <div className="absolute top-2 right-2 flex items-center gap-1">
                    {onEditProduct && (
                      <button
                        type="button"
                        aria-label={`Edit ${item.title || 'product'}`}
                        title="Edit product"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onEditProduct(i);
                        }}
                        className="p-1.5 rounded-full bg-black/70 hover:bg-[#9a3412] text-white transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                    {onDeleteProduct && (
                      <button
                        type="button"
                        aria-label={`Remove ${item.title || 'product'}`}
                        title="Remove product"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onDeleteProduct(i);
                        }}
                        className="p-1.5 rounded-full bg-black/70 hover:bg-red-600 text-white transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="p-3 flex-1 flex flex-col justify-between gap-2.5 border-t border-stone-100 dark:border-stone-800">
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-stone-950 dark:text-stone-50 line-clamp-1 leading-snug">
                    {item.title}
                  </h4>
                  <div className="flex items-baseline gap-2">
                    {item.price && (
                      <span className="text-sm font-bold text-[#9a3412] dark:text-[#ea8c55] tabular-nums">
                        {item.price}
                      </span>
                    )}
                    {item.originalPrice && (
                      <span className="text-xs text-stone-400 line-through tabular-nums">
                        {item.originalPrice}
                      </span>
                    )}
                  </div>
                  {item.description && (
                    <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>

                {safeLink && (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-900 dark:text-stone-100 transition-colors"
                  >
                    <span>Shop Now</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })}

        {onAddProduct && (
          <button
            type="button"
            onClick={onAddProduct}
            aria-label="Add product"
            title="Add product"
            className="w-[78%] sm:w-[252px] shrink-0 snap-start self-stretch min-h-[260px] rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] hover:border-[#9a3412] dark:hover:border-[#ea8c55] text-stone-400 hover:text-[#9a3412] dark:hover:text-[#ea8c55] inline-flex items-center justify-center transition-colors"
          >
            <Plus className="w-6 h-6" />
          </button>
        )}
      </div>

      {!isSingle && interactive && canScrollLeft && (
        <button
          type="button"
          aria-label="Previous product"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            scrollByCard(-1);
          }}
          className="hidden sm:inline-flex absolute left-2 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/95 dark:bg-[#1e222d]/95 border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 shadow-lg hover:scale-105 items-center justify-center transition-all"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      {!isSingle && interactive && canScrollRight && (
        <button
          type="button"
          aria-label="Next product"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            scrollByCard(1);
          }}
          className="hidden sm:inline-flex absolute right-2 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/95 dark:bg-[#1e222d]/95 border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 shadow-lg hover:scale-105 items-center justify-center transition-all"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}

function MediaGalleryBlock({
  postId,
  postSlug,
  media,
  layout = 'grid',
  interactive,
  onExpandImage,
}: {
  postId?: number;
  postSlug?: string;
  media: PostMediaItem[];
  layout?: PostMediaLayout;
  interactive: boolean;
  onExpandImage: (
    url: string,
    caption?: string,
    list?: ImagePlayerItem[],
    index?: number
  ) => void;
}) {
  const [carouselIdx, setCarouselIdx] = useState(0);

  if (media.length === 0) return null;

  const imageItems: ImagePlayerItem[] = media
    .filter((m) => m.kind !== 'video')
    .map((m) => ({ url: m.url, caption: m.caption }));

  const openMediaImage = (item: PostMediaItem) => {
    const idx = imageItems.findIndex(
      (img) => img.url === item.url && (img.caption || '') === (item.caption || '')
    );
    onExpandImage(item.url, item.caption || '', imageItems, idx >= 0 ? idx : 0);
  };

  if (layout === 'carousel') {
    const safeIdx = Math.min(carouselIdx, media.length - 1);
    const active = media[safeIdx];
    return (
      <div className="relative overflow-hidden bg-black">
        {active.kind === 'video' ? (
          <AmbientMediaFrame
            kind="video"
            src={active.url}
            caption={active.caption}
            postId={postId}
            postSlug={postSlug}
            fullWidthOnMobile
          />
        ) : (
          <button
            type="button"
            disabled={!interactive}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openMediaImage(active);
            }}
            className="block w-full text-left"
          >
            <AmbientMediaFrame
              kind="image"
              src={active.url}
              alt={active.caption || `Attachment ${safeIdx + 1}`}
              fallbackLabel={active.caption || 'Photo'}
              caption={active.caption}
              fullWidthOnMobile
            />
          </button>
        )}

        {media.length > 1 && (
          <>
            {interactive && (
              <>
                <button
                  type="button"
                  aria-label="Previous media"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setCarouselIdx((prev) => (prev - 1 + media.length) % media.length);
                  }}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white inline-flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next media"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setCarouselIdx((prev) => (prev + 1) % media.length);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white inline-flex items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/65 text-white text-[11px] font-semibold tabular-nums">
              {safeIdx + 1} / {media.length}
            </span>
          </>
        )}
      </div>
    );
  }

  const gridClass =
    layout === 'stack' || media.length === 1
      ? 'grid-cols-1'
      : layout === 'columns'
        ? media.length === 2
          ? 'grid-cols-2'
          : 'grid-cols-2 sm:grid-cols-3'
        : layout === 'featured'
          ? 'grid-cols-6'
          : 'grid-cols-2';

  return (
    <div className={`w-full grid gap-1 ${gridClass}`}>
      {media.map((item, idx) => {
        const remaining = media.length - 1;
        let spanAndAspect = 'w-full aspect-[4/3]';
        let isFullRow = false;
        if (media.length === 1 || layout === 'stack') {
          spanAndAspect = 'w-full aspect-[16/10]';
          isFullRow = true;
        } else if (layout === 'columns') {
          spanAndAspect = 'w-full aspect-square';
        } else if (layout === 'featured') {
          if (idx === 0) {
            spanAndAspect = 'col-span-6 w-full aspect-[16/9]';
            isFullRow = true;
          } else if (remaining === 1) {
            spanAndAspect = 'col-span-6 w-full aspect-[16/10]';
            isFullRow = true;
          } else if (remaining === 3) {
            spanAndAspect = 'col-span-2 w-full aspect-[4/3]';
          } else {
            spanAndAspect = 'col-span-3 w-full aspect-[4/3]';
          }
        } else if (media.length % 2 === 1 && idx === 0) {
          spanAndAspect = 'col-span-2 w-full aspect-[16/9]';
          isFullRow = true;
        }

        return item.kind === 'video' ? (
          <div
            key={`${item.url}-${idx}`}
            onClick={(e) => e.stopPropagation()}
            className={
              media.length === 1 || layout === 'stack'
                ? 'w-full'
                : spanAndAspect
            }
          >
            <AmbientMediaFrame
              kind="video"
              src={item.url}
              caption={item.caption}
              postId={postId}
              postSlug={postSlug}
              fullWidthOnMobile={media.length === 1 || layout === 'stack'}
              className={media.length > 1 && layout !== 'stack' ? 'h-full' : ''}
            />
          </div>
        ) : media.length === 1 || layout === 'stack' ? (
          <button
            key={`${item.url}-${idx}`}
            type="button"
            disabled={!interactive}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openMediaImage(item);
            }}
            className="w-full block text-left"
          >
            <AmbientMediaFrame
              kind="image"
              src={item.url}
              alt={item.caption || `Attachment ${idx + 1}`}
              fallbackLabel={item.caption || 'Photo'}
              caption={item.caption}
              fullWidthOnMobile
            />
          </button>
        ) : (
          <button
            key={`${item.url}-${idx}`}
            type="button"
            disabled={!interactive}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openMediaImage(item);
            }}
            className={`relative overflow-hidden rounded-none bg-zinc-900 flex items-center justify-center group text-left ${spanAndAspect}`}
          >
            <img
              src={item.url}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-75 saturate-150"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-black/15"
            />
            <SafeImage
              src={item.url}
              alt={item.caption || `Attachment ${idx + 1}`}
              fallbackLabel={item.caption || 'Photo'}
              className="relative z-10 w-full h-full object-contain group-hover:scale-[1.01] transition-transform duration-300"
            />
            {item.caption && (
              <span className="absolute inset-x-0 bottom-0 z-20 px-3 py-1.5 bg-gradient-to-t from-black/75 to-transparent text-xs text-white truncate">
                {item.caption}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default function PostTemplateRenderer({
  postId,
  postSlug,
  postType,
  templateType = 'text',
  templateData = {},
  courseLessons = [],
  pollResults = null,
  compact = false,
  interactive = true,
  isAuthor = false,
  jobAppliedByMe = false,
  enrolledByMe = false,
  enrollmentsCount = 0,
  onPollVoted,
}: PostTemplateRendererProps) {
  const router = useRouter();
  const { user, apiFetch } = useApp();

  const [slideIdx, setSlideIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxImages, setLightboxImages] = useState<ImagePlayerItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [votingIdx, setVotingIdx] = useState<number | null>(null);
  const [pollError, setPollError] = useState('');
  const [jobApplyOpen, setJobApplyOpen] = useState(false);
  const [hasApplied, setHasApplied] = useState(Boolean(jobAppliedByMe));
  const [enrolled, setEnrolled] = useState(Boolean(enrolledByMe));
  const [enrolledCount, setEnrolledCount] = useState(Number(enrollmentsCount ?? 0));
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    setHasApplied(Boolean(jobAppliedByMe));
  }, [jobAppliedByMe]);

  useEffect(() => {
    setEnrolled(Boolean(enrolledByMe));
    setEnrolledCount(Number(enrollmentsCount ?? 0));
  }, [enrolledByMe, enrollmentsCount]);

  const [openLessonId, setOpenLessonId] = useState<string | number | null>(
    courseLessons[0]?.id ?? 0
  );
  const [openTopicKey, setOpenTopicKey] = useState<string | null>(null);

  const openLightbox = (
    url: string,
    caption = '',
    list?: ImagePlayerItem[],
    index = 0
  ) => {
    if (!interactive) return;
    const resolvedList =
      list && list.length > 0 ? list : [{ url, caption }];
    setLightboxImages(resolvedList);
    setLightboxIndex(index >= 0 ? index : 0);
    setLightboxOpen(true);
  };

  const renderLightbox = () => (
    <ImagePlayerModal
      open={lightboxOpen}
      images={lightboxImages}
      initialIndex={lightboxIndex}
      onClose={() => setLightboxOpen(false)}
    />
  );

  const handleToggleEnroll = async () => {
    if (!interactive || enrolling) return;
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setEnrolling(true);
    try {
      const res = await apiFetch(`/api/courses/${postId}/enroll`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          enrolled: boolean;
          enrollmentsCount: number;
        };
        setEnrolled(data.enrolled);
        setEnrolledCount(data.enrollmentsCount);
      }
    } finally {
      setEnrolling(false);
    }
  };

  const renderPollCard = (inWrapper: boolean) => {
    const options = templateData.pollOptions ?? [];
    if (options.length < 2) return null;

    const counts =
      pollResults && pollResults.counts.length === options.length
        ? pollResults.counts
        : options.map(() => 0);
    const totalVotes =
      pollResults?.totalVotes ?? counts.reduce((a, b) => a + b, 0);
    const myVoteIndex = pollResults?.myVoteIndex ?? null;

    const handleVote = async (idx: number) => {
      if (!interactive) return;
      if (!user) {
        router.push('/auth?mode=login');
        return;
      }
      setPollError('');
      setVotingIdx(idx);
      try {
        const res = await apiFetch(`/api/posts/${postId}/vote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ optionIndex: idx }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          pollResults?: PollVoteSummary;
          error?: string;
        };
        if (!res.ok || !data.pollResults) {
          setPollError(data.error || 'Unable to record vote.');
          return;
        }
        onPollVoted?.(data.pollResults);
      } finally {
        setVotingIdx(null);
      }
    };

    return (
      <div
        className={`bg-transparent space-y-2 ${
          !inWrapper && !compact ? 'mx-5 mb-4' : ''
        }`}
      >
        {templateData.pollQuestion && (
          <p className="text-sm font-semibold text-stone-950 dark:text-stone-50">
            {templateData.pollQuestion}
          </p>
        )}

        <RadioGroup
          value={myVoteIndex !== null ? String(myVoteIndex) : ''}
          onValueChange={(val) => void handleVote(Number(val))}
          disabled={!interactive || votingIdx !== null}
          className="space-y-1.5"
        >
          {options.map((opt, idx) => {
            const count = counts[idx] ?? 0;
            const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
            const isSelected = myVoteIndex === idx;
            const isBusy = votingIdx === idx;
            return (
              <label
                key={`${idx}-${opt}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isSelected && interactive && votingIdx === null) {
                    e.preventDefault();
                    void handleVote(idx);
                  }
                }}
                className={`relative block w-full text-left overflow-hidden rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                  !interactive || votingIdx !== null ? 'opacity-90' : 'cursor-pointer'
                } ${
                  isSelected
                    ? 'border-[#9a3412] dark:border-[#ea8c55] bg-transparent'
                    : 'border-stone-200 dark:border-stone-800 bg-transparent hover:border-stone-300 dark:hover:border-stone-700'
                }`}
              >
                <div
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                    isSelected
                      ? 'bg-[#9a3412]/15 dark:bg-[#ea8c55]/20'
                      : 'bg-stone-200/60 dark:bg-stone-800/60'
                  }`}
                  style={{ width: `${totalVotes > 0 ? pct : 0}%` }}
                />
                <div className="relative flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5 font-medium text-stone-900 dark:text-stone-100">
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                    ) : (
                      <RadioGroupItem value={String(idx)} />
                    )}
                    <span>{opt}</span>
                  </span>
                  {totalVotes > 0 && (
                    <span className="text-xs font-semibold tabular-nums text-stone-600 dark:text-stone-300 shrink-0">
                      {pct}%
                    </span>
                  )}
                </div>
              </label>
            );
          })}
        </RadioGroup>

        {totalVotes > 0 && (
          <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums text-right">
            {totalVotes.toLocaleString()} {totalVotes === 1 ? 'vote' : 'votes'}
          </p>
        )}

        {pollError && (
          <p className="text-xs text-red-600 dark:text-red-400">{pollError}</p>
        )}
      </div>
    );
  };

  // 1. PRODUCT TEMPLATE (Carousel view)
  if (postType === 'product' || templateType === 'product' || (templateData.products?.length ?? 0) > 0) {
    return (
      <>
        <ProductCarouselBlock
          products={templateData.products ?? []}
          compact={compact}
          interactive={interactive}
          onExpandImage={openLightbox}
        />
        {renderLightbox()}
      </>
    );
  }

  // 2. JOBS TEMPLATE
  if ((postType === 'job' || templateType === 'jobs') && templateData.job) {
    const job = templateData.job;
    const applyHref = job.applyUrl
      ? normalizeExternalHref(job.applyUrl)
      : job.applyEmail
        ? `mailto:${job.applyEmail}`
        : null;
    const descriptionHtml = job.descriptionMarkdown
      ? markdownToHtml(job.descriptionMarkdown)
      : '';

    return (
      <>
        <div className={compact ? 'space-y-3.5' : 'px-5 pb-4 space-y-4'}>
          {/* Header */}
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span className="w-10 h-10 rounded-lg bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] border border-[#9a3412]/15 dark:border-[#ea8c55]/25 inline-flex items-center justify-center shrink-0 mt-0.5">
                  <Briefcase className="w-5 h-5" />
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {job.company && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 dark:text-stone-300">
                        <Building2 className="w-3.5 h-3.5 text-stone-400" />
                        {job.company}
                      </span>
                    )}
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
                      Hiring
                    </span>
                  </div>
                  <h4 className="text-lg sm:text-xl font-bold text-stone-950 dark:text-stone-50 leading-snug tracking-tight">
                    {job.jobTitle}
                  </h4>
                  {job.subtitle && (
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                      {job.subtitle}
                    </p>
                  )}
                </div>
              </div>

              {!isAuthor &&
                (hasApplied ? (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Applied</span>
                  </span>
                ) : applyHref ? (
                  <a
                    href={applyHref}
                    target={job.applyUrl ? '_blank' : undefined}
                    rel={job.applyUrl ? 'noopener noreferrer' : undefined}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors shrink-0"
                  >
                    {job.applyUrl ? (
                      <ExternalLink className="w-3.5 h-3.5" />
                    ) : (
                      <Mail className="w-3.5 h-3.5" />
                    )}
                    <span>Apply Now</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setJobApplyOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors shrink-0"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>Apply Now</span>
                  </button>
                ))}
            </div>

            {/* Metadata Strip */}
            <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
              {job.location && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-[#161922]">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" />
                  {job.location}
                </span>
              )}
              {job.workMode && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-[#161922]">
                  <Laptop className="w-3.5 h-3.5 text-stone-400" />
                  {job.workMode}
                </span>
              )}
              {job.jobType && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-[#161922]">
                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                  {job.jobType}
                </span>
              )}
              {job.experienceLevel && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700/80 bg-white dark:bg-[#161922]">
                  <Award className="w-3.5 h-3.5 text-stone-400" />
                  {job.experienceLevel}
                </span>
              )}
              {job.salaryRange && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/30 font-semibold text-emerald-800 dark:text-emerald-300">
                  <Wallet className="w-3.5 h-3.5" />
                  {job.salaryRange}
                </span>
              )}
            </div>
          </div>

          {/* Description Body */}
          {descriptionHtml && (
            <div className="pt-3 border-t border-stone-200/70 dark:border-stone-800/80">
              <div
                className="editorial-prose editorial-prose-compact text-sm text-stone-800 dark:text-stone-200"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            </div>
          )}
        </div>

        <JobApplicationDialog
          open={jobApplyOpen}
          postId={postId}
          jobTitle={job.jobTitle}
          company={job.company}
          isAuthor={isAuthor}
          onClose={() => setJobApplyOpen(false)}
          onSubmitted={() => setHasApplied(true)}
        />
      </>
    );
  }

  // 3. COURSE TEMPLATE
  if (postType === 'course' || templateType === 'course') {
    const overview = templateData.courseOverview;
    const totalTopics = courseLessons.reduce(
      (sum, lesson) => sum + (lesson.topics?.length ?? 0),
      0
    );

    return (
      <div className={compact ? 'space-y-3' : 'mx-5 mb-4 space-y-4'}>
        {interactive && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
              <Users className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              <span className="font-semibold tabular-nums">
                {enrolledCount.toLocaleString()}{' '}
                {enrolledCount === 1 ? 'student enrolled' : 'students enrolled'}
              </span>
            </div>

            {!isAuthor && (
              <Button
                type="button"
                size="sm"
                variant={enrolled ? 'outline' : 'default'}
                disabled={enrolling}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  void handleToggleEnroll();
                }}
                className="gap-1.5"
              >
                {enrolling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : enrolled ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <GraduationCap className="w-3.5 h-3.5" />
                )}
                <span>{enrolled ? 'Enrolled' : 'Enroll in Course'}</span>
              </Button>
            )}
          </div>
        )}

        {overview && (overview.bodyText || overview.templateData) && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9a3412] dark:text-[#ea8c55]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Course Overview</span>
            </div>
            {overview.bodyText && (
              <p className="text-sm text-stone-700 dark:text-stone-300 whitespace-pre-wrap leading-relaxed">
                {overview.bodyText}
              </p>
            )}
            {overview.templateData &&
              hasRenderableTemplateContent(
                overview.templateType ?? 'post',
                overview.templateData
              ) && (
                <PostTemplateRenderer
                  postId={postId}
                  postSlug={postSlug}
                  templateType={overview.templateType ?? 'post'}
                  templateData={overview.templateData}
                  pollResults={pollResults}
                  compact
                  interactive={interactive}
                  onPollVoted={onPollVoted}
                />
              )}
          </div>
        )}

        {courseLessons.length > 0 && (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9a3412] dark:text-[#ea8c55]">
                <GraduationCap className="w-4 h-4" />
                <span>Course Curriculum</span>
              </div>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {courseLessons.length}{' '}
                {courseLessons.length === 1 ? 'lesson' : 'lessons'} · {totalTopics}{' '}
                {totalTopics === 1 ? 'topic' : 'topics'}
              </span>
            </div>

            <div className="space-y-2">
              {courseLessons.map((lesson, lIdx) => {
                const lessonKey = lesson.id ?? lIdx;
                const isLessonOpen = openLessonId === lessonKey;
                return (
                  <div
                    key={lessonKey}
                    className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isLessonOpen}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOpenLessonId(isLessonOpen ? null : lessonKey);
                      }}
                      className="w-full px-4 py-3 text-left flex items-start justify-between gap-3 hover:bg-stone-50 dark:hover:bg-stone-800/50 transition-colors"
                    >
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
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-medium text-stone-500 tabular-nums">
                          {lesson.topics.length}{' '}
                          {lesson.topics.length === 1 ? 'topic' : 'topics'}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-stone-500 transition-transform ${
                            isLessonOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isLessonOpen && (
                      <div className="border-t border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800/70">
                        {lesson.topics.length === 0 ? (
                          <p className="px-4 py-3 text-xs text-stone-400">
                            No topics added to this lesson yet.
                          </p>
                        ) : (
                          lesson.topics.map((topic, tIdx) => {
                            const tKey = `${lessonKey}-${topic.id ?? tIdx}`;
                            const isTopicOpen = openTopicKey === tKey;
                            return (
                              <div key={tKey} className="bg-stone-50/40 dark:bg-[#101216]/40">
                                <button
                                  type="button"
                                  aria-expanded={isTopicOpen}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setOpenTopicKey(isTopicOpen ? null : tKey);
                                  }}
                                  className="w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-stone-100/70 dark:hover:bg-stone-800/60 transition-colors"
                                >
                                  <span className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 truncate">
                                    {lIdx + 1}.{tIdx + 1} {topic.title}
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 shrink-0 capitalize">
                                    <span>{topic.templateType}</span>
                                    <ChevronDown
                                      className={`w-3.5 h-3.5 transition-transform ${
                                        isTopicOpen ? 'rotate-180' : ''
                                      }`}
                                    />
                                  </span>
                                </button>

                                {isTopicOpen && (
                                  <div className="px-4 pb-4 pt-2 space-y-3 border-t border-stone-200/60 dark:border-stone-800/60">
                                    {topic.contentHtml && (
                                      <div
                                        className="editorial-prose text-sm"
                                        dangerouslySetInnerHTML={{
                                          __html: topic.contentHtml,
                                        }}
                                      />
                                    )}
                                    {topic.templateData &&
                                      hasRenderableTemplateContent(
                                        topic.templateType,
                                        topic.templateData
                                      ) && (
                                        <PostTemplateRenderer
                                          postId={postId}
                                          postSlug={postSlug}
                                          templateType={topic.templateType}
                                          templateData={topic.templateData}
                                          compact
                                          interactive={interactive}
                                        />
                                      )}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {renderLightbox()}
      </div>
    );
  }

  // 4. LEGACY CAROUSEL
  if (templateType === 'carousel') {
    const slides = templateData.slides ?? [];
    if (slides.length === 0) return null;
    const safeIdx = Math.min(slideIdx, slides.length - 1);
    const active = slides[safeIdx];

    return (
      <div
        className={`relative overflow-hidden border-y border-stone-200/80 dark:border-stone-800 bg-stone-950 ${
          compact ? 'rounded-lg border' : ''
        }`}
      >
        <div className={compact ? 'aspect-[16/9] relative' : 'aspect-[16/10] relative'}>
          <SafeImage
            src={active.imageUrl}
            alt={active.title || `Slide ${safeIdx + 1}`}
            fallbackLabel={active.title || 'Carousel Slide'}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pt-10 pb-3.5 text-white">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                {active.title && (
                  <p className="text-sm font-semibold truncate">{active.title}</p>
                )}
                {active.caption && (
                  <p className="text-xs text-stone-200 line-clamp-2 mt-0.5">
                    {active.caption}
                  </p>
                )}
              </div>
              <span className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded bg-black/60 text-white shrink-0">
                {safeIdx + 1} / {slides.length}
              </span>
            </div>
          </div>

          {slides.length > 1 && interactive && (
            <>
              <button
                type="button"
                aria-label="Previous slide"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length);
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white inline-flex items-center justify-center transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next slide"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSlideIdx((prev) => (prev + 1) % slides.length);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-black/60 hover:bg-black/80 text-white inline-flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {slides.length > 1 && (
          <div className="bg-stone-100 dark:bg-[#101216] px-4 py-2 flex items-center justify-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Go to slide ${i + 1}`}
                disabled={!interactive}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSlideIdx(i);
                }}
                className={`h-1.5 rounded-sm transition-all ${
                  i === safeIdx
                    ? 'w-6 bg-[#9a3412] dark:bg-[#ea8c55]'
                    : 'w-2 bg-stone-300 dark:bg-stone-700 hover:bg-stone-400'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // 5. LEGACY GALLERY
  if (templateType === 'gallery') {
    const images = templateData.images ?? [];
    if (images.length === 0) return null;
    const shown = images.slice(0, 4);
    const remaining = images.length - 4;

    return (
      <>
        <div
          className={`grid gap-1.5 bg-stone-100 dark:bg-[#101216] p-1.5 border-y border-stone-200/80 dark:border-stone-800 ${
            shown.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          } ${compact ? 'rounded-lg border' : ''}`}
        >
          {shown.map((photo, idx) => {
            const isLastWithMore = idx === 3 && remaining > 0;
            const spanFull = shown.length === 3 && idx === 0;
            const galleryList = images.map((img) => ({
              url: img.imageUrl,
              caption: img.caption || '',
            }));
            return (
              <button
                key={`${photo.imageUrl}-${idx}`}
                type="button"
                disabled={!interactive}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openLightbox(photo.imageUrl, photo.caption || '', galleryList, idx);
                }}
                className={`relative overflow-hidden rounded-lg border border-stone-200/70 dark:border-stone-800 group text-left ${
                  spanFull ? 'col-span-2 aspect-[16/9]' : 'aspect-[4/3]'
                }`}
              >
                <SafeImage
                  src={photo.imageUrl}
                  alt={photo.caption || `Gallery photo ${idx + 1}`}
                  fallbackLabel={photo.caption || 'Gallery'}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                {isLastWithMore && (
                  <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-white text-lg font-bold">
                    +{remaining} more
                  </div>
                )}
              </button>
            );
          })}
        </div>
        {renderLightbox()}
      </>
    );
  }

  // 6. LEGACY POLL
  if (templateType === 'poll') {
    return renderPollCard(false);
  }

  // 7. LEGACY QUOTE
  if (templateType === 'quote') {
    if (!templateData.quoteText) return null;
    return (
      <div
        className={`mx-5 mb-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/90 dark:bg-[#101216] p-5 ${
          compact ? 'mx-0 mb-0 p-4' : ''
        }`}
      >
        <Quote className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55] mb-2.5" />
        <blockquote className="font-display text-lg sm:text-xl text-stone-950 dark:text-stone-50 leading-snug">
          “{templateData.quoteText}”
        </blockquote>
        {templateData.quoteAuthor && (
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            — {templateData.quoteAuthor}
          </p>
        )}
      </div>
    );
  }

  // 8. RICH POST ATTACHMENTS (default 'post', or 'text' / 'article' with attachments)
  const media = templateData.media ?? [];
  const audios =
    templateData.audios && templateData.audios.length > 0
      ? templateData.audios
      : templateData.audio?.url
        ? [templateData.audio]
        : [];
  const documents = templateData.documents ?? [];
  const hasPoll = (templateData.pollOptions?.length ?? 0) >= 2;
  const chart =
    templateData.chart &&
    templateData.chart.labels.length > 0 &&
    templateData.chart.values.length > 0
      ? templateData.chart
      : null;
  const quiz = templateData.quiz && templateData.quiz.questions.length > 0 ? templateData.quiz : null;
  const qaItems = templateData.qaItems ?? [];
  const comparison = templateData.comparison ?? [];

  const hasAnyBlock =
    media.length > 0 ||
    audios.length > 0 ||
    documents.length > 0 ||
    hasPoll ||
    Boolean(chart) ||
    Boolean(quiz) ||
    qaItems.length > 0 ||
    comparison.length >= 2;

  if (!hasAnyBlock) return null;

  const hasPaddedAttachments =
    audios.length > 0 ||
    documents.length > 0 ||
    hasPoll ||
    Boolean(chart) ||
    Boolean(quiz) ||
    qaItems.length > 0 ||
    comparison.length >= 2;

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Photo & Video Grid */}
      {media.length > 0 && (
        <MediaGalleryBlock
          postId={postId}
          postSlug={postSlug}
          media={media}
          layout={templateData.mediaLayout}
          interactive={interactive}
          onExpandImage={openLightbox}
        />
      )}

      {hasPaddedAttachments && (
        <div className={compact ? 'space-y-2.5' : 'px-5 pb-3 space-y-3'}>

      {/* Audio Players */}
      {audios.length > 0 && (
        <div onClick={(e) => e.stopPropagation()} className="space-y-2">
          {audios.map((item, idx) => (
            <audio
              key={`${item.url}-${idx}`}
              src={item.url}
              controls
              preload="metadata"
              className="w-full h-10"
            />
          ))}
        </div>
      )}

      {/* Document Downloads */}
      {documents.length > 0 && (
        <div className="space-y-2">
          {documents.map((doc, idx) => (
            <a
              key={`${doc.url}-${idx}`}
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              download={doc.name}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-transparent hover:border-[#9a3412]/50 dark:hover:border-[#ea8c55]/50 px-3.5 py-2.5 transition-colors group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55]">
                    {doc.name}
                  </p>
                  {doc.sizeBytes ? (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {formatFileSize(doc.sizeBytes)}
                    </p>
                  ) : null}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] shrink-0">
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </span>
            </a>
          ))}
        </div>
      )}

      {/* Poll */}
      {hasPoll && renderPollCard(true)}

      {/* Chart */}
      {chart && <ChartBlock chart={chart} />}

      {/* Quiz */}
      {quiz && <QuizBlock quiz={quiz} interactive={interactive} />}

      {/* Q&A Accordion */}
      {qaItems.length > 0 && <QaAccordionBlock items={qaItems} />}

      {/* Visual Comparison */}
      {comparison.length >= 2 && (
        <ComparisonBlock items={comparison} onExpandImage={openLightbox} />
      )}
        </div>
      )}

      {renderLightbox()}
    </div>
  );
}
