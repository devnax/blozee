import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Posts · Admin Panel · blozee',
  description: 'Manage, moderate, publish, and categorize essays on blozee.',
  robots: { index: false, follow: false },
};

export default function AdminPostsPage() {
  return <AdminDashboardClient section="posts" />;
}
