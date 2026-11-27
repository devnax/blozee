import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Admin Panel · blozee',
  description: 'Platform administration, content moderation, user management, and analytics.',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminDashboardClient section="dashboard" />;
}
