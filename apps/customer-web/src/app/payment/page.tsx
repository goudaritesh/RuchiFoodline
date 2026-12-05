'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ShieldCheck, CreditCard } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

function PaymentContent() {
  const sp = useSearchParams();
  const orderId = sp.get('orderId') || '';
  const router = useRouter();
  const { user } = useAuth();
  const [method, setMethod] = useState<'UPI_SANDBOX' | 'CARD_SANDBOX' | 'NETBANKING_SANDBOX'>('UPI_SANDBOX');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: order, isLoading } = useQuery({
    queryKey: ['order-pay', orderId],
    enabled: Boolean(user && orderId),
    queryFn: () => apiFetch<any>(`/orders/${orderId}`),
  });

  const payMut = useMutation({
    mutationFn: async (simulateSuccess: boolean) => {
      const created = await apiFetch<any>('/payments/create', {
        method: 'POST',
        body: JSON.stringify({ orderId, method }),
      });
      const verified = await apiFetch<any>('/payments/verify', {
        method: 'POST',
        body: JSON.stringify({ paymentId: created.id, simulateSuccess }),
      });
      return verified;
    },
    onSuccess: (res) => {
      if (res.verified) {
        router.push(`/order-confirmation?orderId=${orderId}`);
      } else {
        setErrMsg('Simulated payment failed. Order remains PENDING; you can retry.');
      }
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  if (!orderId) return <div className="mx-auto max-w-3xl p-8 text-sm">No order selected for payment.</div>;
  if (isLoading) return <div className="mx-auto max-w-3xl p-8 text-sm">Loading payment gateway...</div>;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-stone-100 pb-4">
          <div>
            <h1 className="text-xl font-bold text-stone-900">Sandbox Payment Gateway</h1>
            <p className="text-xs text-stone-500">Order {order?.orderNumber} • Mock / Cashfree Sandbox Abstraction</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-brand-deep">
            <ShieldCheck className="h-3.5 w-3.5" /> Verified Checkout
          </span>
        </div>

        <div className="mt-5 rounded-xl bg-stone-50 p-4 flex items-center justify-between">
          <span className="text-sm font-medium text-stone-600">Amount Payable</span>
          <span className="text-2xl font-bold text-brand-deep">₹{Number(order?.totalAmount || 0).toFixed(2)}</span>
        </div>

        <div className="mt-5 space-y-2">
          <div className="text-xs font-semibold uppercase text-stone-500">Select Sandbox Payment Method</div>
          {[
            { id: 'UPI_SANDBOX', label: 'UPI Sandbox (Instant Mock UPI)' },
            { id: 'CARD_SANDBOX', label: 'Card Sandbox (Test Visa / Mastercard)' },
            { id: 'NETBANKING_SANDBOX', label: 'Net Banking Sandbox' },
          ].map((opt) => (
            <label key={opt.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-stone-200 p-3 text-sm">
              <input
                type="radio"
                name="payMethod"
                checked={method === opt.id}
                onChange={() => setMethod(opt.id as any)}
                className="accent-brand-deep"
              />
              <CreditCard className="h-4 w-4 text-stone-500" />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        {errMsg && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{errMsg}</div>}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            disabled={payMut.isPending}
            onClick={() => payMut.mutate(true)}
            className="flex-1 rounded-xl bg-brand-deep py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-stone-300"
          >
            {payMut.isPending ? 'Verifying Payment & FEFO Stock...' : 'Complete Payment (Simulate Success)'}
          </button>
          <button
            disabled={payMut.isPending}
            onClick={() => payMut.mutate(false)}
            className="rounded-xl border border-rose-300 px-4 py-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
          >
            Simulate Failure
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PaymentPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading payment...</div>}>
      <PaymentContent />
    </Suspense>
  );
}
