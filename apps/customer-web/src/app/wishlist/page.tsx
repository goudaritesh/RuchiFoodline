'use client';

import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, resolveImageUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function WishlistPage() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: items, isLoading } = useQuery({
    queryKey: ['wishlist'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/wishlist'),
  });

  const moveToCart = useMutation({
    mutationFn: async (productId: string) => {
      await apiFetch('/cart/items', { method: 'POST', body: JSON.stringify({ productId, quantity: 1 }) });
      await apiFetch('/wishlist/toggle', { method: 'POST', body: JSON.stringify({ productId }) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wishlist'] });
      qc.invalidateQueries({ queryKey: ['cart'] });
    },
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Your Wishlist</h1>
        <Link href="/login" className="mt-4 inline-block rounded-xl bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white">Sign In</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-stone-900">Saved Wishlist</h1>
      {isLoading ? (
        <div className="mt-6 text-sm text-stone-500">Loading wishlist...</div>
      ) : !items?.length ? (
        <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-10 text-center text-stone-500">
          No items in your wishlist yet.
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((w) => (
            <div key={w.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <img src={resolveImageUrl(w.product.images?.[0]?.url)} alt={w.product.name} className="h-40 w-full rounded-xl object-cover" />
              <div className="mt-3 font-semibold text-stone-900">{w.product.name}</div>
              <div className="text-sm font-bold text-brand-deep">₹{w.product.basePrice.toFixed(0)}</div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => moveToCart.mutate(w.productId)}
                  className="flex-1 rounded-xl bg-brand-deep py-2 text-xs font-semibold text-white"
                >
                  Move to Cart
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
