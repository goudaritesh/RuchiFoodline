'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function AccountPage() {
  const { user, logout } = useAuth();

  const { data: notifications } = useQuery({
    queryKey: ['my-notifications'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/notifications'),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">My Account</h1>
        <p className="mt-2 text-sm text-stone-600">Sign in to view orders, addresses, and notifications.</p>
        <div className="mt-5 flex justify-center gap-3">
          <Link href="/login" className="rounded-xl bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white">Sign In</Link>
          <Link href="/register" className="rounded-xl border border-stone-300 px-5 py-2.5 text-sm font-semibold">Register</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">{user.fullName}</h1>
          <p className="text-sm text-stone-600">{user.email} • Role: {user.primaryRole}</p>
        </div>
        <button onClick={() => logout()} className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold hover:bg-stone-50">
          Sign Out
        </button>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Link href="/orders" className="rounded-2xl border border-stone-200 bg-white p-5 hover:border-brand-fresh">
          <div className="font-bold text-brand-deep">Order History</div>
          <div className="mt-1 text-xs text-stone-500">View past orders, invoices, and tracking</div>
        </Link>
        <Link href="/addresses" className="rounded-2xl border border-stone-200 bg-white p-5 hover:border-brand-fresh">
          <div className="font-bold text-brand-deep">Saved Addresses</div>
          <div className="mt-1 text-xs text-stone-500">Manage delivery locations</div>
        </Link>
        <Link href="/wishlist" className="rounded-2xl border border-stone-200 bg-white p-5 hover:border-brand-fresh">
          <div className="font-bold text-brand-deep">My Wishlist</div>
          <div className="mt-1 text-xs text-stone-500">Saved spices &amp; pantry items</div>
        </Link>
      </div>

      <div className="mt-8 rounded-2xl border border-stone-200 bg-white p-6">
        <h2 className="text-lg font-bold">Notifications</h2>
        <div className="mt-4 space-y-2">
          {!notifications?.length ? (
            <p className="text-sm text-stone-500">No notifications yet.</p>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className="rounded-xl border border-stone-100 bg-stone-50 p-3.5 text-sm">
                <div className="font-semibold text-stone-900">{n.title}</div>
                <div className="text-xs text-stone-600">{n.body}</div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
