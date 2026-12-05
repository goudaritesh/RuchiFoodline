'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, MailCheck } from 'lucide-react';
import { apiFetch, setSessionAuth } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function RegisterPage() {
  const { refreshUser } = useAuth();
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendOtp = async () => {
    setError(null);
    setOtpHint(null);
    if (!email.trim()) {
      setError('Please enter your genuine email address first.');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await apiFetch<{ message: string; sandboxPreviewOtp?: string }>('/auth/send-verification-otp', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setOtpSent(true);
      setOtpHint(
        res.sandboxPreviewOtp
          ? `${res.message} Sandbox Preview OTP: ${res.sandboxPreviewOtp}`
          : res.message,
      );
    } catch (err: any) {
      setError(err.message || 'Could not verify email domain.');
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
    if (!otpSent || !emailOtp.trim()) {
      setError('Please verify your genuine email ID with the 6-digit OTP first.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiFetch<{ accessToken: string; refreshToken: string; user: unknown }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
          emailOtp: emailOtp.trim(),
        }),
      });
      setSessionAuth({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
      await refreshUser();
      router.push('/');
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-stone-200 bg-white p-7 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#00572B]">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Genuine Email Verification Enabled
        </div>
        <h1 className="mt-2 font-serif text-2xl font-bold text-stone-900">Create Customer Account</h1>
        <p className="mt-1 text-xs text-stone-600">
          Only real email domains (DNS MX verified + OTP) and strong passwords are accepted. Disposable domains are blocked.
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
            <input id="reg-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ananya Mohanty" className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-xs font-semibold text-stone-700">Genuine Email ID</label>
            <div className="mt-1 flex gap-2">
              <input id="reg-email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" className="flex-1 rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
              <button
                type="button"
                disabled={sendingOtp}
                onClick={sendOtp}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#8B0000] px-3 py-2 text-xs font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
              >
                <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {sendingOtp ? 'Checking...' : otpSent ? 'Resend OTP' : 'Verify Email'}
              </button>
            </div>
          </div>

          {otpSent && (
            <div>
              <label htmlFor="reg-otp" className="block text-xs font-semibold text-stone-700">6-Digit Email Verification OTP</label>
              <input id="reg-otp" required maxLength={6} value={emailOtp} onChange={(e) => setEmailOtp(e.target.value)} placeholder="Enter 6-digit OTP" className="mt-1 w-full rounded-xl border border-[#00572B] bg-emerald-50/40 px-3 py-2.5 text-sm font-mono tracking-widest" />
            </div>
          )}

          <div>
            <label htmlFor="reg-phone" className="block text-xs font-semibold text-stone-700">Phone (Optional)</label>
            <input id="reg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91..." className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
          </div>

          <div>
            <label htmlFor="reg-pass" className="block text-xs font-semibold text-stone-700">Strong Password</label>
            <input id="reg-pass" required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 8 chars, A-Z, a-z, 0-9, symbol" className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
          </div>

          <div>
            <label htmlFor="reg-cpass" className="block text-xs font-semibold text-stone-700">Confirm Password</label>
            <input id="reg-cpass" required minLength={8} type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter password" className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
          </div>

          <button
            disabled={submitting}
            className="w-full rounded-full bg-[#C81017] py-3 text-sm font-semibold text-white transition hover:bg-[#8B0000] disabled:bg-stone-300"
          >
            {submitting ? 'Creating Verified Account...' : 'Create Verified Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-stone-600">
          Already registered? <Link href="/login" className="font-semibold text-[#8B0000] hover:underline">Sign In</Link>
        </p>
      </div>
    </div>
  );
}
