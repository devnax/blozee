import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Reports · Admin Panel · blozee',
  description: 'Review flagged content reports and export platform CSV datasets.',
  robots: { index: false, follow: false },
};

export default function AdminReportsPage() {
  return <AdminDashboardClient section="reports" />;
}
