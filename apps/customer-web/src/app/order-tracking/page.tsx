'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { PackageCheck, Truck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

function TrackingContent() {
  const sp = useSearchParams();
  const { user } = useAuth();
  const [queryId, setQueryId] = useState(sp.get('order') || '');
  const [lookupKey, setLookupKey] = useState(sp.get('order') || '');

  const { data: order, error } = useQuery({
    queryKey: ['track-order', lookupKey],
    enabled: Boolean(user && lookupKey),
    queryFn: () => apiFetch<any>(`/orders/${lookupKey}`),
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-bold text-stone-900">Track Your Order</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setLookupKey(queryId.trim());
        }}
        className="mt-4 flex gap-2"
      >
        <input
          value={queryId}
          onChange={(e) => setQueryId(e.target.value)}
          placeholder="Enter Order Number (e.g. RCH-2026-...)"
          className="flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm"
        />
        <button className="rounded-xl bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white">Track</button>
      </form>

      {!user && <p className="mt-4 text-sm text-stone-500">Sign in to inspect your order timeline.</p>}
      {error && <div className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{(error as Error).message}</div>}

      {order && (
        <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-4">
            <div>
              <div className="text-lg font-bold text-brand-deep">{order.orderNumber}</div>
              <div className="text-xs text-stone-500">Tracking: {order.shipment?.trackingNumber} • {order.shipment?.carrier}</div>
            </div>
            <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-brand-deep">{order.status}</span>
          </div>

          <div className="mt-5 space-y-3">
            {(Array.isArray(order.shipment?.timeline) ? order.shipment.timeline : []).map((step: any, i: number) => (
              <div key={i} className="flex items-center gap-3 text-sm">
                {i === 0 ? <PackageCheck className="h-4 w-4 text-brand-fresh" /> : <Truck className="h-4 w-4 text-brand-deep" />}
                <span className="font-semibold">{step.status}</span>
                <span className="ml-auto text-xs text-stone-500">{new Date(step.at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrderTrackingPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading tracker...</div>}>
      <TrackingContent />
    </Suspense>
  );
}
