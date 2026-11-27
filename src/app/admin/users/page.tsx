import type { Metadata } from 'next';
import AdminDashboardClient from '@/components/AdminDashboardClient';

export const metadata: Metadata = {
  title: 'Users · Admin Panel · blozee',
  description: 'Manage members, account verification, MFA resets, and suspensions.',
  robots: { index: false, follow: false },
};

export default function AdminUsersPage() {
  return <AdminDashboardClient section="users" />;
}
