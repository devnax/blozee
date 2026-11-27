import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Settings · Admin Panel · blozee',
  description: 'Configure signup alert recipients, storage diagnostics, and server cache controls.',
  robots: { index: false, follow: false },
};

export default function AdminSettingsPage() {
  return <AdminDashboardClient section="settings" />;
}
