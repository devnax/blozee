'use client';

import { useRouter } from 'next/navigation';
import ReelsPlayerModal from '@/components/ReelsPlayerModal';

export default function ReelsIndexPage() {
  const router = useRouter();

  return (
    <ReelsPlayerModal
      open
      initialPostId={null}
      onClose={() => router.push('/')}
    />
  );
}
