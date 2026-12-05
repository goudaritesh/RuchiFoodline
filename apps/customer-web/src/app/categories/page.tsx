'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, resolveImageUrl } from '@/lib/api';

export default function CategoriesPage() {
  const { data: categories, isLoading } = useQuery({
    queryKey: ['all-categories'],
    queryFn: () => apiFetch<any[]>('/categories'),
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="border-b border-stone-200 pb-4">
        <span className="text-xs font-bold uppercase tracking-widest text-[#ED1C24]">Ruchi Pantry Range</span>
        <h1 className="font-serif text-3xl font-bold text-stone-900">Product Categories</h1>
        <p className="mt-1 text-sm text-stone-500">Explore pure spices, durum pasta, vermicelli, teas, and festive gift hampers.</p>
      </div>

      {isLoading ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-stone-200" />)}
        </div>
      ) : (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {(categories || []).map((c) => (
            <Link
              key={c.id}
              href={`/products?category=${c.slug}`}
              className="group overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:border-[#ED1C24] hover:shadow-md"
            >
              <div className="aspect-[16/10] bg-[#F2EAE7] overflow-hidden">
                <img
                  src={resolveImageUrl(c.imageUrl)}
                  alt={c.name}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-lg font-bold text-[#8B0000]">{c.name}</h2>
                  <span className="rounded-full bg-[#F2EAE7] px-3 py-1 text-xs font-semibold text-[#8B0000]">
                    {c._count?.products ?? 0} items
                  </span>
                </div>
                <p className="mt-2 text-xs text-stone-600">{c.description}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
