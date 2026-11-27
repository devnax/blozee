import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Activity Log · Admin Panel · blozee',
  description: 'Track live community activity and signup email delivery logs.',
  robots: { index: false, follow: false },
};

export default function AdminActivityPage() {
  return <AdminDashboardClient section="activity" />;
}
