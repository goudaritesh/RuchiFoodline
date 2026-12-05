'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, ShoppingBag, Star } from 'lucide-react';
import { apiFetch, resolveImageUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useRouter } from 'next/navigation';

export interface ProductCardItem {
  id: string;
  sku: string;
  name: string;
  slug: string;
  unitLabel: string;
  basePrice: number;
  mrp: number;
  availableStock: number;
  inStock: boolean;
  avgRating: number;
  reviewCount: number;
  category?: { name: string; slug: string };
  images?: { url: string; altText?: string }[];
}

export function ProductCard({ product }: { product: ProductCardItem }) {
  const { user } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: wishlistItems } = useQuery({
    queryKey: ['wishlist'],
    enabled: Boolean(user),
    staleTime: 30_000,
    queryFn: () => apiFetch<Array<{ id?: string; productId: string }>>('/wishlist'),
  });

  const isLiked = Boolean(user && wishlistItems?.some((w) => w.productId === product.id));

  const toggleWishlistMut = useMutation({
    mutationFn: () =>
      apiFetch<{ wishlisted: boolean }>('/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id }),
      }),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: ['wishlist'] });
      const prev = qc.getQueryData<Array<{ id?: string; productId: string }>>(['wishlist']) || [];
      const exists = prev.some((w) => w.productId === product.id);
      const next = exists
        ? prev.filter((w) => w.productId !== product.id)
        : [{ id: `optimistic-${product.id}`, productId: product.id }, ...prev];
      qc.setQueryData(['wishlist'], next);
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(['wishlist'], ctx.prev);
    },
    onSuccess: (res) => {
      setFeedback(res.wishlisted ? 'Saved!' : 'Removed');
      setTimeout(() => setFeedback(null), 1400);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['wishlist'] });
    },
  });

  const imgSrc = resolveImageUrl(product.images?.[0]?.url);
  const discountPct =
    product.mrp > product.basePrice
      ? Math.round(((product.mrp - product.basePrice) / product.mrp) * 100)
      : 0;

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) {
      router.push('/login');
      return;
    }
    setAdding(true);
    try {
      await apiFetch('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, quantity: 1 }),
      });
      setFeedback('Added!');
      setTimeout(() => setFeedback(null), 1500);
    } catch (err: any) {
      setFeedback(err.message || 'Error');
    } finally {
      setAdding(false);
    }
  };

  const handleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      router.push('/login');
      return;
    }
    if (!toggleWishlistMut.isPending) {
      toggleWishlistMut.mutate();
    }
  };

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:border-[#ED1C24]/50 hover:shadow-lg">
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square w-full shrink-0 overflow-hidden border-b border-stone-100 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24]"
      >
        <div className="absolute inset-0 flex items-center justify-center p-3">
          <img
            src={imgSrc}
            alt={`${product.name} (${product.unitLabel})`}
            loading="lazy"
            decoding="async"
            className="max-h-full max-w-full object-contain transition duration-300 group-hover:scale-105"
          />
        </div>
        {discountPct > 0 && (
          <span className="absolute left-3 top-3 rounded-full bg-[#B91C1C] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            Save {discountPct}%
          </span>
        )}
        {/* Pure Veg Indicator */}
        <span
          title="100% Vegetarian"
          aria-label="100% Vegetarian product"
          className="absolute left-3 bottom-3 flex h-4 w-4 items-center justify-center rounded-sm border border-[#00572B] bg-white"
        >
          <span className="h-2 w-2 rounded-full bg-[#00572B]" />
        </span>
        <button
          type="button"
          onClick={handleWishlist}
          aria-pressed={isLiked}
          aria-label={isLiked ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className={`absolute right-3 top-3 rounded-full border p-2 shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24] ${
            isLiked
              ? 'border-[#FCA5A5] bg-rose-50 text-[#DC2626]'
              : 'border-stone-200 bg-white/95 text-stone-700 hover:text-[#DC2626]'
          }`}
        >
          <Heart className={`h-4 w-4 transition ${isLiked ? 'fill-[#DC2626] text-[#DC2626] scale-110' : ''}`} />
        </button>
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-stone-600">
          <span className="truncate uppercase tracking-wide text-[#00572B]">{product.category?.name || 'Grocery'}</span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-amber-800">
            <Star className="h-3.5 w-3.5 fill-[#FFCB05] text-[#D97706]" aria-hidden="true" />
            {product.avgRating > 0 ? product.avgRating : '4.8'}
          </span>
        </div>

        <Link
          href={`/products/${product.slug}`}
          className="mt-1.5 line-clamp-2 min-h-[2.75rem] font-serif text-base font-bold leading-snug text-stone-900 hover:text-[#8B0000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24] rounded"
        >
          {product.name}
        </Link>
        <div className="mt-1 text-xs text-stone-600">
          {product.unitLabel} •{' '}
          <span className={product.inStock ? 'text-[#00572B] font-semibold' : 'text-rose-700 font-semibold'}>
            {product.inStock ? `${product.availableStock} in stock` : 'Out of stock'}
          </span>
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <div>
            <span className="text-lg font-bold text-[#8B0000]">₹{product.basePrice.toFixed(0)}</span>
            {product.mrp > product.basePrice && (
              <span className="ml-1.5 text-xs text-stone-500 line-through">₹{product.mrp.toFixed(0)}</span>
            )}
          </div>
          <button
            type="button"
            disabled={!product.inStock || adding}
            onClick={handleAddToCart}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#C81017] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#8B0000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B0000] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-stone-400"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            {feedback || (adding ? '...' : 'Add to Cart')}
          </button>
        </div>
      </div>
    </div>
  );
}
