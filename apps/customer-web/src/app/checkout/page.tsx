'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { recordOrderInFirestore } from '@/lib/firebase-db';

const addrSchema = z.object({
  label: z.string().min(2),
  recipient: z.string().min(2),
  phone: z.string().min(8),
  line1: z.string().min(4),
  city: z.string().min(2),
  state: z.string().min(2),
  postalCode: z.string().min(4),
});

function CheckoutContent() {
  const { user, firebaseUser } = useAuth();
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [couponCode, setCouponCode] = useState(sp.get('coupon') || '');
  const [notes, setNotes] = useState('');
  const [showNewAddr, setShowNewAddr] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: cart } = useQuery({
    queryKey: ['cart'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<{ items: any[]; subtotal: number }>('/cart'),
  });

  const { data: addresses } = useQuery({
    queryKey: ['addresses'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/auth/addresses'),
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm<z.infer<typeof addrSchema>>({
    resolver: zodResolver(addrSchema),
  });

  const addAddrMut = useMutation({
    mutationFn: (values: z.infer<typeof addrSchema>) =>
      apiFetch('/auth/addresses', { method: 'POST', body: JSON.stringify({ ...values, isDefault: true }) }),
    onSuccess: (created: any) => {
      qc.invalidateQueries({ queryKey: ['addresses'] });
      setSelectedAddressId(created.id);
      setShowNewAddr(false);
      reset();
    },
  });

  const placeOrderMut = useMutation({
    mutationFn: () => {
      const addrId = selectedAddressId || addresses?.[0]?.id;
      return apiFetch<any>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          addressId: addrId || undefined,
          couponCode: couponCode || undefined,
          notes: notes || undefined,
        }),
      });
    },
    onSuccess: (order) => {
      if (firebaseUser?.uid && order?.id) {
        const items = cart?.items || [];
        const itemSlugs = items
          .map((i: any) => String(i.product?.slug || i.productId || 'item'))
          .filter(Boolean);
        recordOrderInFirestore({
          uid: firebaseUser.uid,
          orderId: String(order.id),
          orderNumber: String(order.orderNumber || order.id),
          itemsCount: Math.max(1, items.reduce((s: number, i: any) => s + Number(i.quantity || 1), 0)),
          itemSlugs: itemSlugs.length ? itemSlugs : ['ruchi-order'],
          subtotal: Number(order.subtotal ?? cart?.subtotal ?? 0),
          discountAmount: Number(order.discountAmount ?? 0),
          totalAmount: Number(order.totalAmount ?? cart?.subtotal ?? 0),
        }).catch(() => {
          // Non-blocking Firestore sync
        });
      }
      qc.invalidateQueries({ queryKey: ['cart'] });
      router.push(`/payment?orderId=${order.id}`);
    },
    onError: (e: Error) => setErrorMsg(e.message),
  });

  if (!user) return <div className="mx-auto max-w-4xl p-8 text-sm">Please sign in to checkout.</div>;

  const activeAddressId = selectedAddressId || addresses?.[0]?.id || '';
  const subtotal = cart?.subtotal ?? 0;
  const delivery = subtotal >= 499 || subtotal === 0 ? 0 : 40;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-stone-900">Checkout</h1>
      {errorMsg && <div className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errorMsg}</div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">1. Delivery Address</h2>
              <button
                onClick={() => setShowNewAddr(!showNewAddr)}
                className="text-xs font-semibold text-brand-deep hover:underline"
              >
                {showNewAddr ? 'Cancel' : '+ Add New Address'}
              </button>
            </div>

            {addresses?.length ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {addresses.map((a) => (
                  <label
                    key={a.id}
                    className={`cursor-pointer rounded-xl border p-3.5 text-sm ${
                      activeAddressId === a.id ? 'border-brand-deep bg-brand-soft/40' : 'border-stone-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="addr"
                      checked={activeAddressId === a.id}
                      onChange={() => setSelectedAddressId(a.id)}
                      className="mr-2 accent-brand-deep"
                    />
                    <span className="font-semibold">{a.label}</span> — {a.recipient}
                    <div className="mt-1 text-xs text-stone-600">
                      {a.line1}, {a.city}, {a.state} {a.postalCode}
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-stone-500">No saved addresses yet. Add one below.</p>
            )}

            {showNewAddr && (
              <form onSubmit={handleSubmit((v) => addAddrMut.mutate(v))} className="mt-4 grid gap-3 sm:grid-cols-2 border-t border-stone-100 pt-4">
                <input {...register('label')} placeholder="Label (Home/Office)" className="rounded-lg border p-2 text-sm" />
                <input {...register('recipient')} placeholder="Recipient Name" className="rounded-lg border p-2 text-sm" />
                <input {...register('phone')} placeholder="Phone" className="rounded-lg border p-2 text-sm" />
                <input {...register('line1')} placeholder="Street Address" className="rounded-lg border p-2 text-sm" />
                <input {...register('city')} placeholder="City" className="rounded-lg border p-2 text-sm" />
                <input {...register('state')} placeholder="State" className="rounded-lg border p-2 text-sm" />
                <input {...register('postalCode')} placeholder="Postal Code" className="rounded-lg border p-2 text-sm" />
                <button type="submit" className="rounded-lg bg-brand-deep px-4 py-2 text-xs font-semibold text-white">
                  Save Address
                </button>
                {Object.keys(errors).length > 0 && (
                  <div className="sm:col-span-2 text-xs text-rose-600">Please complete all required address fields.</div>
                )}
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6">
            <h2 className="text-lg font-bold">2. Order Notes &amp; Coupon</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Coupon code (optional)"
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Delivery instructions (optional)"
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-6 h-fit">
          <h2 className="text-lg font-bold">Order Review</h2>
          <div className="mt-3 space-y-2 text-xs text-stone-600">
            {(cart?.items || []).map((i) => (
              <div key={i.id} className="flex justify-between">
                <span>{i.product.name} × {i.quantity}</span>
                <span className="font-semibold">₹{i.lineTotal.toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-stone-100 pt-3 text-sm space-y-1.5">
            <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal.toFixed(2)}</span></div>
            <div className="flex justify-between"><span>Delivery</span><span>{delivery === 0 ? 'FREE' : `₹${delivery.toFixed(2)}`}</span></div>
            <div className="flex justify-between text-xs text-stone-500"><span>Est. 5% GST &amp; Coupon</span><span>Calculated on confirm</span></div>
          </div>
          <button
            disabled={!cart?.items?.length || placeOrderMut.isPending}
            onClick={() => placeOrderMut.mutate()}
            className="mt-6 w-full rounded-xl bg-brand-deep py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-stone-300"
          >
            {placeOrderMut.isPending ? 'Creating Order...' : 'Place Order & Proceed to Pay'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading checkout...</div>}>
      <CheckoutContent />
    </Suspense>
  );
}
