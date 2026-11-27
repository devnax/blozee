'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import PostEditorView from '@/components/PostEditorView';
import type { BlogPost } from '@/lib/types';

export default function EditPostPage() {
  const params = useParams<{ id: string }>();
  const { apiFetch } = useApp();
  const [post, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const postId = Number(params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      setError('Invalid essay ID.');
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const res = await apiFetch(`/api/posts/${postId}`);
        if (!res.ok) {
          setError('Essay not found or you do not have permission to edit it.');
          return;
        }
        const data = (await res.json()) as { post: BlogPost };
        setPost(data.post);
      } catch {
        setError('Unable to load essay.');
      } finally {
        setLoading(false);
      }
    })();
  }, [apiFetch, params.id]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <div className="h-10 w-60 bg-stone-200 dark:bg-stone-800 rounded animate-pulse mb-6" />
        <div className="h-96 bg-stone-200/70 dark:bg-stone-800/60 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-24 text-center">
        <h1 className="text-2xl font-semibold text-stone-950 dark:text-stone-50 mb-3">
          {error || 'Essay not found'}
        </h1>
        <Link
          href="/analytics"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Analytics
        </Link>
      </div>
    );
  }

  return <PostEditorView existingPost={post} />;
}
