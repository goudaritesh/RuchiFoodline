'use client';

import React, { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, ShoppingBag, Star, CheckCircle2, Sparkles } from 'lucide-react';
import { apiFetch, resolveImageUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function ProductDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [qty, setQty] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const { data: product, isLoading } = useQuery({
    queryKey: ['product-detail', id],
    queryFn: () => apiFetch<any>(`/products/${id}`),
  });

  const { data: recs } = useQuery({
    queryKey: ['product-recs', product?.id],
    enabled: Boolean(product?.id),
    queryFn: () =>
      apiFetch<{ recommendations: any[]; frequently_bought_together: any[] }>('/ai/recommendations', {
        method: 'POST',
        body: JSON.stringify({ targetProductId: product.id, limit: 4 }),
      }),
  });

  const { data: wishlistItems } = useQuery({
    queryKey: ['wishlist'],
    enabled: Boolean(user),
    staleTime: 30_000,
    queryFn: () => apiFetch<Array<{ id?: string; productId: string }>>('/wishlist'),
  });

  const isLiked = Boolean(user && product?.id && wishlistItems?.some((w) => w.productId === product.id));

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
      setStatusMsg(res.wishlisted ? 'Added to wishlist!' : 'Removed from wishlist.');
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['wishlist'] });
    },
  });

  const addToCartMut = useMutation({
    mutationFn: () =>
      apiFetch('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, variantId: selectedVariantId, quantity: qty }),
      }),
    onSuccess: () => setStatusMsg('Added to your cart!'),
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const reviewMut = useMutation({
    mutationFn: () =>
      apiFetch(`/products/${product.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      }),
    onSuccess: () => {
      setComment('');
      qc.invalidateQueries({ queryKey: ['product-detail', id] });
      setStatusMsg('Review submitted!');
    },
  });

  if (isLoading) return <div className="mx-auto max-w-6xl p-8 text-sm text-stone-500">Loading product...</div>;
  if (!product) return <div className="mx-auto max-w-6xl p-8 text-sm text-rose-600">Product not found.</div>;

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku,
    description: product.description || product.shortDescription || product.name,
    image: resolveImageUrl(product.images?.[0]?.url),
    brand: { '@type': 'Brand', name: 'Ruchi Foodline' },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: Number(product.basePrice).toFixed(2),
      availability:
        (product.availableStock ?? 0) > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
    },
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <div className="grid gap-8 rounded-2xl border border-stone-200 bg-white p-6 md:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-stone-100 bg-white p-6 flex items-center justify-center aspect-square">
          <img
            src={resolveImageUrl(product.images?.[0]?.url)}
            alt={`${product.name} — Ruchi Foodline`}
            decoding="async"
            fetchPriority="high"
            className="h-full w-full object-contain"
          />
        </div>

        <div className="flex flex-col">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-fresh">
            <span>{product.category?.name}</span>
            <span>•</span>
            <span>SKU: {product.sku}</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-stone-900 sm:text-3xl">{product.name}</h1>
          <div className="mt-2 flex items-center gap-2 text-sm text-amber-600">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            <span className="font-semibold">{product.avgRating || 'No ratings yet'}</span>
            <span className="text-stone-400">({product.reviewCount} reviews)</span>
          </div>

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-3xl font-bold text-brand-deep">₹{product.basePrice.toFixed(2)}</span>
            {product.mrp > product.basePrice && (
              <span className="text-base text-stone-400 line-through">₹{product.mrp.toFixed(2)}</span>
            )}
          </div>

          <p className="mt-4 text-sm leading-relaxed text-stone-600">{product.description}</p>

          {product.variants?.length > 0 && (
            <div className="mt-5">
              <div className="text-xs font-semibold uppercase text-stone-500">Pack Size</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {product.variants.map((v: any) => (
                  <button
                    key={v.id}
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      selectedVariantId === v.id
                        ? 'border-brand-deep bg-brand-soft text-brand-deep'
                        : 'border-stone-300 text-stone-700'
                    }`}
                  >
                    {v.name} — ₹{Number(v.price).toFixed(0)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center gap-2 text-sm">
            <CheckCircle2 className={`h-4 w-4 ${product.inStock ? 'text-brand-fresh' : 'text-rose-500'}`} />
            <span className="font-medium">
              {product.inStock
                ? `${product.availableStock} non-expired units available (FEFO verified)`
                : 'Currently out of stock'}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded-xl border border-stone-300">
              <button onClick={() => setQty(Math.max(1, qty - 1))} className="px-3 py-2 text-sm font-bold">-</button>
              <span className="px-3 py-2 text-sm font-semibold">{qty}</span>
              <button onClick={() => setQty(qty + 1)} className="px-3 py-2 text-sm font-bold">+</button>
            </div>
            <button
              disabled={!product.inStock || addToCartMut.isPending}
              onClick={() => (user ? addToCartMut.mutate() : router.push('/login'))}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-deep px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-stone-300"
            >
              <ShoppingBag className="h-4 w-4" />
              Add to Cart
            </button>
            <button
              type="button"
              onClick={() => (user ? toggleWishlistMut.mutate() : router.push('/login'))}
              aria-pressed={isLiked}
              aria-label={isLiked ? 'Remove from wishlist' : 'Add to wishlist'}
              className={`rounded-xl border p-3 transition ${
                isLiked
                  ? 'border-[#FCA5A5] bg-rose-50 text-[#DC2626]'
                  : 'border-stone-300 text-stone-700 hover:bg-stone-50 hover:text-[#DC2626]'
              }`}
            >
              <Heart className={`h-5 w-5 transition ${isLiked ? 'fill-[#DC2626] text-[#DC2626]' : ''}`} />
            </button>
          </div>

          {statusMsg && (
            <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-brand-deep">
              {statusMsg}
            </div>
          )}

          {product.attributes?.length > 0 && (
            <div className="mt-6 border-t border-stone-100 pt-4">
              <h3 className="text-xs font-semibold uppercase text-stone-500">Product Attributes</h3>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                {product.attributes.map((a: any) => (
                  <div key={a.id} className="rounded-lg bg-stone-50 p-2">
                    <dt className="text-stone-500">{a.attrKey}</dt>
                    <dd className="font-semibold text-stone-800">{a.attrValue}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>

      {/* AI Similar Products */}
      {recs?.recommendations?.length ? (
        <section className="mt-10 rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-stone-900">Similar Products (AI Content Recommendation)</h2>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recs.recommendations.map((r) => (
              <Link key={r.product_id} href={`/products/${r.product_id}`} className="rounded-xl border border-stone-200 p-4 hover:border-brand-fresh">
                <div className="text-xs text-brand-fresh">{r.category_name}</div>
                <div className="mt-1 font-semibold text-stone-900">{r.name}</div>
                <div className="mt-1 text-sm font-bold text-brand-deep">₹{Number(r.base_price).toFixed(0)}</div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Reviews */}
      <section className="mt-10 rounded-2xl border border-stone-200 bg-white p-6">
        <h2 className="text-lg font-bold text-stone-900">Customer Reviews</h2>
        {user && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reviewMut.mutate();
            }}
            className="mt-4 space-y-3 rounded-xl bg-stone-50 p-4"
          >
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold">Rating:</label>
              <select
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>{n} Stars</option>
                ))}
              </select>
            </div>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required
              placeholder="Share your experience with aroma, packaging, or freshness..."
              className="w-full rounded-xl border border-stone-300 bg-white p-3 text-sm"
              rows={2}
            />
            <button className="rounded-xl bg-brand-deep px-4 py-2 text-xs font-semibold text-white">
              Submit Review
            </button>
          </form>
        )}

        <div className="mt-5 space-y-3">
          {!product.reviews?.length ? (
            <p className="text-sm text-stone-500">No reviews yet. Be the first to review!</p>
          ) : (
            product.reviews.map((rev: any) => (
              <div key={rev.id} className="rounded-xl border border-stone-100 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-stone-800">{rev.user?.fullName || 'Customer'}</span>
                  <span className="font-semibold text-amber-600">{rev.rating} / 5 ★</span>
                </div>
                <p className="mt-1 text-sm text-stone-600">{rev.comment}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
