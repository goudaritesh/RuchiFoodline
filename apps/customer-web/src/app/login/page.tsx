'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('customer@ruchifoodline.demo');
  const [password, setPassword] = useState('Customer@1234');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.push('/');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl border border-[#E5CEC0] bg-white p-7 shadow-sm">
        <h1 className="font-serif text-2xl font-bold text-stone-900">Sign In</h1>
        <p className="mt-1 text-xs text-stone-500">
          Sign in to your Ruchi Foodline account to view orders, saved items, and delivery addresses.
        </p>

        {error && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          <div>
            <label className="text-xs font-semibold text-stone-700">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-stone-700">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>
          <button
            disabled={submitting}
            className="w-full rounded-xl bg-[#8B0000] py-3 text-sm font-semibold text-white transition hover:bg-[#6e0000] disabled:bg-stone-300"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-stone-600">
          New shopper?{' '}
          <Link href="/register" className="font-semibold text-[#8B0000] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
