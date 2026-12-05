'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flame, MailCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendOptionalOtp = async () => {
    setError(null);
    setOtpHint(null);
    if (!email.trim()) {
      setError('Please enter your email address first.');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await apiFetch<{ message: string; sandboxPreviewOtp?: string }>('/auth/send-verification-otp', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setOtpHint(
        res.sandboxPreviewOtp
          ? `${res.message} Sandbox Preview OTP: ${res.sandboxPreviewOtp}`
          : res.message,
      );
    } catch (err: any) {
      setError(err.message || 'Could not send optional backend verification OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
        emailOtp: emailOtp.trim() || undefined,
      });
      router.push('/');
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-[#E5CEC0] bg-white p-7 shadow-sm">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
          <Flame className="h-3.5 w-3.5 text-amber-600" />
          Firebase Auth + Firestore Profile (ruchifoofline)
        </div>
        <h1 className="mt-3 font-serif text-2xl font-bold text-stone-900">Create Customer Account</h1>
        <p className="mt-1 text-xs text-stone-600">
          Sign up with Email &amp; Password via Firebase Authentication and automatically store your profile in Cloud Firestore.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}
        {otpHint && (
          <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-[#00572B]">
            {otpHint}
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-5 space-y-3.5">
          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold text-stone-700">Full Name</label>
            <input
              id="reg-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ananya Mohanty"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold text-stone-700">Email Address</label>
            <div className="mt-1 flex gap-2">
              <input
                id="reg-email"
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={sendOptionalOtp}
                disabled={sendingOtp}
                title="Optional backend API OTP sync"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#E5CEC0] bg-[#FAF8F4] px-3 py-2 text-xs font-semibold text-[#8B0000] transition hover:bg-[#F2EAE7] disabled:opacity-50"
              >
                <MailCheck className="h-3.5 w-3.5" />
                {sendingOtp ? 'Sending...' : 'Sync OTP'}
              </button>
            </div>
          </div>

          {otpHint && (
            <div>
              <label htmlFor="reg-otp" className="block text-xs font-semibold text-stone-700">Backend Verification OTP (Optional)</label>
              <input
                id="reg-otp"
                maxLength={6}
                value={emailOtp}
                onChange={(e) => setEmailOtp(e.target.value)}
                placeholder="6-digit code"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm tracking-widest"
              />
            </div>
          )}

          <div>
            <label htmlFor="reg-phone" className="block text-xs font-semibold text-stone-700">Phone (Optional)</label>
            <input
              id="reg-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-xs font-semibold text-stone-700">Password</label>
            <input
              id="reg-password"
              required
              minLength={6}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="reg-confirm" className="block text-xs font-semibold text-stone-700">Confirm Password</label>
            <input
              id="reg-confirm"
              required
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm"
            />
          </div>

          <button
            disabled={submitting}
            className="w-full rounded-xl bg-[#8B0000] py-3 text-sm font-semibold text-white transition hover:bg-[#6e0000] disabled:bg-stone-300"
          >
            {submitting ? 'Creating Firebase Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-stone-600">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-[#8B0000] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
