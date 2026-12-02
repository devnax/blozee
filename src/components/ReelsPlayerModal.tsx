'use client';

import {
  ChevronDown,
  ChevronUp,
  Flame,
  Heart,
  Loader2,
  MessageSquare,
  Play,
  Repeat2,
  Share2,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import CommentSection from '@/components/CommentSection';
import RepostModal from '@/components/RepostModal';
import { getPostPath, getReelPath, getUserProfilePath, stripHtmlToText } from '@/lib/sanitize';
import type { BlogPost } from '@/lib/types';

interface ReelsPlayerModalProps {
  open: boolean;
  initialPostId?: number | null;
  initialPostSlug?: string | null;
  onClose?: () => void;
}

function getPrimaryVideoUrl(post: BlogPost): string {
  const mediaItem = (post.templateData?.media ?? []).find(
    (m) => m.kind === 'video' && m.url
  );
  return mediaItem?.url || '';
}

export default function ReelsPlayerModal({
  open,
  initialPostId = null,
  initialPostSlug = null,
  onClose,
}: ReelsPlayerModalProps) {
  const router = useRouter();
  const { user, apiFetch, resolveMediaUrl } = useApp();

  const handleClose = useCallback(() => {
    if (onClose) {
      onClose();
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/');
    }
  }, [onClose, router]);

  const [filter, setFilter] = useState<'all' | 'following' | 'trending'>('all');
  const [videos, setVideos] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [pausedMap, setPausedMap] = useState<Record<number, boolean>>({});
  const [commentsPostId, setCommentsPostId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Record<number, HTMLVideoElement | null>>({});

  const loadReels = useCallback(
    async (mode: 'all' | 'following' | 'trending', offset = 0, append = false) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          filter: mode,
          limit: '12',
          offset: String(offset),
        });
        if (offset === 0) {
          if (initialPostSlug) {
            params.set('initialPostSlug', initialPostSlug);
          } else if (initialPostId) {
            params.set('initialPostId', String(initialPostId));
          }
        }
        const res = await apiFetch(`/api/videos/reels?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            videos?: BlogPost[];
            hasMore?: boolean;
          };
          const incoming = data.videos ?? [];
          setHasMore(Boolean(data.hasMore));
          if (append) {
            setVideos((prev) => {
              const seen = new Set(prev.map((p) => p.id));
              return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
            });
          } else {
            setVideos(incoming);
            setActiveIdx(0);
            scrollerRef.current?.scrollTo({ top: 0 });
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, initialPostId, initialPostSlug]
  );

  useEffect(() => {
    if (!open) {
      setCommentsPostId(null);
      return;
    }
    void loadReels(filter, 0, false);
  }, [filter, loadReels, open]);

  // Lock page scrollbar while Reels player is open
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [open]);

  // Play only the currently active reel video
  useEffect(() => {
    if (!open) return;
    videos.forEach((v, idx) => {
      const el = videoRefs.current[v.id];
      if (!el) return;
      if (idx === activeIdx && !pausedMap[v.id]) {
        el.muted = muted;
        void el.play().catch(() => {
          el.muted = true;
          void el.play().catch(() => {});
        });
      } else {
        el.pause();
      }
    });
  }, [activeIdx, muted, open, pausedMap, videos]);

  const scrollToReel = useCallback(
    (index: number) => {
      if (index < 0 || index >= videos.length) return;
      setActiveIdx(index);
      const container = scrollerRef.current;
      if (!container) return;
      container.scrollTo({
        top: index * container.clientHeight,
        behavior: 'smooth',
      });
    },
    [videos.length]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (commentsPostId !== null) {
          setCommentsPostId(null);
        } else {
          handleClose();
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToReel(activeIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToReel(activeIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIdx, commentsPostId, handleClose, open, scrollToReel]);

  const handleScroll = () => {
    const container = scrollerRef.current;
    if (!container || container.clientHeight <= 0) return;
    const nextIdx = Math.round(container.scrollTop / container.clientHeight);
    if (nextIdx !== activeIdx && nextIdx >= 0 && nextIdx < videos.length) {
      setActiveIdx(nextIdx);
      setCommentsPostId(null);
      if (nextIdx >= videos.length - 2 && hasMore && !loading) {
        void loadReels(filter, videos.length, true);
      }
    }
  };

  const handleToggleLike = async (post: BlogPost) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { liked: boolean; likesCount: number };
      setVideos((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, likedByMe: data.liked, likesCount: data.likesCount }
            : item
        )
      );
    }
  };

  const handleToggleFollow = async (authorId: number) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    const res = await apiFetch(`/api/users/${authorId}/follow`, { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as { following: boolean };
      setVideos((prev) =>
        prev.map((item) =>
          item.authorId === authorId
            ? { ...item, authorFollowedByMe: data.following }
            : item
        )
      );
    }
  };

  const handleShare = async (post: BlogPost) => {
    const url = `${window.location.origin}${getReelPath(post)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(post.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!open || videos.length === 0) return;
    const current = videos[activeIdx];
    if (!current) return;
    const targetPath = getReelPath(current);
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  }, [activeIdx, open, videos]);

  const activeCommentsPost =
    commentsPostId !== null ? videos.find((v) => v.id === commentsPostId) ?? null : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Reels video player"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[45] bg-black text-white flex flex-col overflow-hidden"
        >
          {/* Top Bar: Following / Trending / All + Close */}
          <div className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 sm:px-6 py-3.5 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-none">
            <div className="flex items-center gap-1.5 bg-black/55 backdrop-blur-md border border-white/15 rounded-full p-1 pointer-events-auto">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  filter === 'all'
                    ? 'bg-white text-stone-950'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                For You
              </button>
              <button
                type="button"
                onClick={() => setFilter('following')}
                className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                  filter === 'following'
                    ? 'bg-white text-stone-950'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Following</span>
              </button>
              <button
                type="button"
                onClick={() => setFilter('trending')}
                className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
                  filter === 'trending'
                    ? 'bg-white text-stone-950'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Trending</span>
              </button>
            </div>

            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Unmute reels' : 'Mute reels'}
                className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 inline-flex items-center justify-center"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close reels"
                className="w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Desktop Prev / Next Vertical Reel Switcher */}
          {videos.length > 1 && (
            <div className="hidden md:flex flex-col gap-2 fixed right-6 top-1/2 -translate-y-1/2 z-30">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => scrollToReel(activeIdx - 1)}
                aria-label="Previous video"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 backdrop-blur-md border border-white/15 inline-flex items-center justify-center"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={activeIdx >= videos.length - 1}
                onClick={() => scrollToReel(activeIdx + 1)}
                aria-label="Next video"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-30 backdrop-blur-md border border-white/15 inline-flex items-center justify-center"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Main Snap-Scroll Stage */}
          <div className="flex-1 flex min-h-0 relative">
            <div
              ref={scrollerRef}
              onScroll={handleScroll}
              className="flex-1 h-full overflow-y-auto snap-y snap-mandatory scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {loading && videos.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <Loader2 className="w-7 h-7 animate-spin text-[#ea8c55]" />
                </div>
              ) : videos.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center px-6 text-center gap-3">
                  <p className="text-base font-semibold">
                    {filter === 'following'
                      ? 'No videos from followed writers yet'
                      : 'No videos available right now'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('trending')}
                    className="px-4 py-2 rounded-full bg-[#ea8c55] text-stone-950 text-xs font-bold"
                  >
                    Watch Trending Videos
                  </button>
                </div>
              ) : (
                videos.map((post, idx) => {
                  const rawVideoUrl = getPrimaryVideoUrl(post);
                  const videoSrc = rawVideoUrl ? resolveMediaUrl(rawVideoUrl) : '';
                  const summary =
                    post.title ||
                    stripHtmlToText(post.contentHtml || '').slice(0, 120);
                  const isPaused = Boolean(pausedMap[post.id]);

                  return (
                    <section
                      key={post.id}
                      className="h-full w-full snap-start snap-always relative flex items-center justify-center bg-black"
                    >
                      <div className="relative w-full h-full md:max-w-[460px] md:h-[calc(100vh-32px)] md:rounded-2xl overflow-hidden bg-zinc-950 flex items-center justify-center shadow-2xl">
                        <video
                          ref={(el) => {
                            videoRefs.current[post.id] = el;
                          }}
                          src={videoSrc}
                          loop
                          playsInline
                          muted={muted}
                          onClick={() => {
                            const el = videoRefs.current[post.id];
                            if (!el) return;
                            if (el.paused) {
                              setPausedMap((prev) => ({ ...prev, [post.id]: false }));
                              void el.play().catch(() => {});
                            } else {
                              setPausedMap((prev) => ({ ...prev, [post.id]: true }));
                              el.pause();
                            }
                          }}
                          className="w-full h-full object-contain cursor-pointer"
                        />

                        {isPaused && (
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                            <span className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center">
                              <Play className="w-7 h-7 fill-current translate-x-0.5" />
                            </span>
                          </div>
                        )}

                        {/* Bottom Author & Caption Overlay */}
                        <div className="absolute inset-x-0 bottom-0 p-4 pr-16 bg-gradient-to-t from-black/90 via-black/55 to-transparent space-y-2">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <Link
                              href={getUserProfilePath({
                                id: post.authorId,
                                username: post.authorUsername,
                              })}
                              onClick={onClose}
                              className="flex items-center gap-2 font-semibold text-sm hover:underline"
                            >
                              {post.authorPhoto ? (
                                <img
                                  src={resolveMediaUrl(post.authorPhoto)}
                                  alt={post.authorName}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover border border-white/30"
                                />
                              ) : (
                                <span className="w-9 h-9 rounded-full bg-[#ea8c55] text-stone-950 text-xs font-bold inline-flex items-center justify-center">
                                  {post.authorName.slice(0, 2).toUpperCase()}
                                </span>
                              )}
                              <span>{post.authorName}</span>
                            </Link>

                            {user?.id !== post.authorId && (
                              <button
                                type="button"
                                onClick={() => void handleToggleFollow(post.authorId)}
                                className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 border transition-colors ${
                                  post.authorFollowedByMe
                                    ? 'border-white/30 bg-white/15 text-white'
                                    : 'border-[#ea8c55] bg-[#ea8c55] text-stone-950'
                                }`}
                              >
                                {post.authorFollowedByMe ? (
                                  <>
                                    <UserCheck className="w-3 h-3" />
                                    <span>Following</span>
                                  </>
                                ) : (
                                  <>
                                    <UserPlus className="w-3 h-3" />
                                    <span>Follow</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>

                          {summary && (
                            <p className="text-xs sm:text-sm text-white/90 line-clamp-3 leading-snug">
                              {summary}
                            </p>
                          )}

                          <Link
                            href={getPostPath(post)}
                            onClick={onClose}
                            className="inline-block text-[11px] font-semibold text-[#ea8c55] hover:underline"
                          >
                            View full post →
                          </Link>
                        </div>

                        {/* Right Action Rail (Like, Comment, Share) */}
                        <div className="absolute right-3 bottom-16 flex flex-col items-center gap-4 z-20">
                          <button
                            type="button"
                            onClick={() => void handleToggleLike(post)}
                            className="flex flex-col items-center gap-1"
                            aria-label="Like reel"
                          >
                            <span
                              className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center border ${
                                post.likedByMe
                                  ? 'bg-rose-600 border-rose-500 text-white'
                                  : 'bg-black/45 border-white/20 text-white hover:bg-black/70'
                              }`}
                            >
                              <Heart className={`w-5 h-5 ${post.likedByMe ? 'fill-current' : ''}`} />
                            </span>
                            <span className="text-[11px] font-semibold tabular-nums">
                              {post.likesCount.toLocaleString()}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setCommentsPostId((cur) =>
                                cur === post.id ? null : post.id
                              )
                            }
                            className="flex flex-col items-center gap-1"
                            aria-label="Comments"
                          >
                            <span className="w-11 h-11 rounded-full bg-black/45 border border-white/20 hover:bg-black/70 backdrop-blur-md flex items-center justify-center">
                              <MessageSquare className="w-5 h-5" />
                            </span>
                            <span className="text-[11px] font-semibold tabular-nums">
                              {post.commentsCount.toLocaleString()}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (!user) {
                                router.push('/auth?mode=login');
                                return;
                              }
                              const rootAuthorId = post.repostedPost
                                ? post.repostedPost.authorId
                                : post.authorId;
                              if (user.id === rootAuthorId) return;
                              setRepostTarget(post);
                            }}
                            disabled={
                              user?.id ===
                              (post.repostedPost ? post.repostedPost.authorId : post.authorId)
                            }
                            className="flex flex-col items-center gap-1 disabled:opacity-50"
                            aria-label="Repost reel"
                            title={
                              user?.id ===
                              (post.repostedPost ? post.repostedPost.authorId : post.authorId)
                                ? 'Cannot repost your own post'
                                : post.repostedByMe
                                  ? 'Manage repost'
                                  : 'Repost to feed'
                            }
                          >
                            <span
                              className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center border ${
                                post.repostedByMe
                                  ? 'bg-[#9a3412] border-[#ea8c55] text-white'
                                  : 'bg-black/45 border-white/20 text-white hover:bg-black/70'
                              }`}
                            >
                              <Repeat2 className="w-5 h-5" />
                            </span>
                            <span className="text-[11px] font-semibold tabular-nums">
                              {post.repostsCount.toLocaleString()}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleShare(post)}
                            className="flex flex-col items-center gap-1"
                            aria-label="Copy video link"
                          >
                            <span className="w-11 h-11 rounded-full bg-black/45 border border-white/20 hover:bg-black/70 backdrop-blur-md flex items-center justify-center">
                              <Share2 className="w-5 h-5" />
                            </span>
                            <span className="text-[11px] font-semibold">
                              {copiedId === post.id ? 'Copied!' : 'Share'}
                            </span>
                          </button>
                        </div>

                        {idx === activeIdx && loading && (
                          <div className="sr-only">Active reel {idx + 1}</div>
                        )}
                      </div>
                    </section>
                  );
                })
              )}
            </div>

            {/* Side / Bottom Comments Sheet inside Reels */}
            {activeCommentsPost && (
              <div className="fixed inset-x-0 bottom-0 md:static md:w-96 md:h-full z-40 max-h-[75vh] md:max-h-full bg-[#161922] border-t md:border-t-0 md:border-l border-white/15 flex flex-col rounded-t-2xl md:rounded-none shadow-2xl">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                  <span className="text-sm font-bold">
                    Comments ({activeCommentsPost.commentsCount})
                  </span>
                  <button
                    type="button"
                    onClick={() => setCommentsPostId(null)}
                    aria-label="Close comments"
                    className="w-8 h-8 rounded-full hover:bg-white/10 inline-flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                  <CommentSection
                    postId={activeCommentsPost.id}
                    postAuthorId={activeCommentsPost.authorId}
                    darkSurface
                    onCountChange={(count) => {
                      setVideos((prev) =>
                        prev.map((v) =>
                          v.id === activeCommentsPost.id
                            ? { ...v, commentsCount: count }
                            : v
                        )
                      );
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <RepostModal
            open={Boolean(repostTarget)}
            post={repostTarget}
            onClose={() => setRepostTarget(null)}
            onSuccess={({ reposted, repostsCount, rootPostId }) => {
              setVideos((prev) =>
                prev.map((item) => {
                  if (item.id === rootPostId) {
                    return { ...item, repostedByMe: reposted, repostsCount };
                  }
                  if (item.repostedPost && item.repostedPost.id === rootPostId) {
                    return { ...item, repostedByMe: reposted };
                  }
                  return item;
                })
              );
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
