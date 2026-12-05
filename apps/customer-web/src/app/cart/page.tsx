'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, ArrowRight } from 'lucide-react';
import { apiFetch, resolveImageUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function CartPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [couponCode, setCouponCode] = useState('');
  const [couponInfo, setCouponInfo] = useState<{ valid: boolean; discountAmount: number; message?: string } | null>(null);

  const { data: cart, isLoading } = useQuery({
    queryKey: ['cart'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<{ id: string; items: any[]; subtotal: number }>('/cart'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) =>
      apiFetch(`/cart/items/${id}`, { method: 'PUT', body: JSON.stringify({ quantity }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cart'] }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/cart/items/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cart'] }),
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Your Shopping Cart</h1>
        <p className="mt-2 text-sm text-stone-600">Sign in to view and manage your cart.</p>
        <Link href="/login" className="mt-5 inline-block rounded-xl bg-brand-deep px-6 py-3 text-sm font-semibold text-white">
          Sign In
        </Link>
      </div>
    );
  }

  const subtotal = cart?.subtotal ?? 0;
  const delivery = subtotal >= 499 || subtotal === 0 ? 0 : 40;
  const discount = couponInfo?.valid ? couponInfo.discountAmount : 0;
  const estimatedTotal = Math.max(0, subtotal - discount + delivery);

  const applyCoupon = async () => {
    try {
      const res = await apiFetch<any>('/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: couponCode, subtotal }),
      });
      setCouponInfo(res);
    } catch (e: any) {
      setCouponInfo({ valid: false, discountAmount: 0, message: e.message });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-stone-900">Shopping Cart</h1>

      {isLoading ? (
        <div className="mt-6 text-sm text-stone-500">Loading cart...</div>
      ) : !cart?.items?.length ? (
        <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-12 text-center">
          <p className="text-stone-600">Your cart is empty.</p>
          <Link href="/products" className="mt-4 inline-block rounded-xl bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white">
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {cart.items.map((item) => (
              <div key={item.id} className="flex items-center gap-4 rounded-2xl border border-stone-200 bg-white p-4">
                <img src={resolveImageUrl(item.product.imageUrl)} alt={item.product.name} className="h-20 w-24 rounded-xl object-cover" />
                <div className="flex-1">
                  <Link href={`/products/${item.product.slug}`} className="font-semibold text-stone-900 hover:text-brand-deep">
                    {item.product.name}
                  </Link>
                  <div className="text-xs text-stone-500">{item.product.unitLabel} • ₹{item.unitPrice.toFixed(2)} each</div>
                </div>
                <div className="flex items-center rounded-lg border border-stone-300">
                  <button onClick={() => updateMut.mutate({ id: item.id, quantity: item.quantity - 1 })} className="px-2.5 py-1 font-bold">-</button>
                  <span className="px-2.5 text-sm font-semibold">{item.quantity}</span>
                  <button onClick={() => updateMut.mutate({ id: item.id, quantity: item.quantity + 1 })} className="px-2.5 py-1 font-bold">+</button>
                </div>
                <div className="w-20 text-right font-bold text-brand-deep">₹{item.lineTotal.toFixed(2)}</div>
                <button onClick={() => removeMut.mutate(item.id)} className="text-stone-400 hover:text-rose-600" aria-label="Remove">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6 h-fit">
            <h2 className="text-lg font-bold text-stone-900">Order Summary</h2>
            <div className="mt-4 flex gap-2">
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="Coupon (e.g. RUCHI10)"
                className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm uppercase"
              />
              <button onClick={applyCoupon} className="rounded-xl border border-brand-deep px-3 py-2 text-xs font-semibold text-brand-deep">
                Apply
              </button>
            </div>
            {couponInfo && (
              <div className={`mt-2 text-xs font-medium ${couponInfo.valid ? 'text-brand-fresh' : 'text-rose-600'}`}>
                {couponInfo.valid ? `Saved ₹${couponInfo.discountAmount.toFixed(2)}!` : couponInfo.message}
              </div>
            )}

            <dl className="mt-5 space-y-2 border-t border-stone-100 pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-stone-600">Subtotal</dt><dd className="font-semibold">₹{subtotal.toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-600">Discount</dt><dd className="font-semibold text-brand-fresh">-₹{discount.toFixed(2)}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-600">Delivery</dt><dd className="font-semibold">{delivery === 0 ? 'FREE' : `₹${delivery.toFixed(2)}`}</dd></div>
              <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-bold text-brand-deep">
                <dt>Estimated Total</dt>
                <dd>₹{estimatedTotal.toFixed(2)}</dd>
              </div>
            </dl>

            <Link
              href={`/checkout${couponInfo?.valid ? `?coupon=${encodeURIComponent(couponCode.toUpperCase())}` : ''}`}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-deep px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Proceed to Checkout <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
