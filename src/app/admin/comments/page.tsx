import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Comments · Admin Panel · blozee',
  description: 'Inspect and moderate community comments and replies across blozee.',
  robots: { index: false, follow: false },
};

export default function AdminCommentsPage() {
  return <AdminDashboardClient section="comments" />;
}
