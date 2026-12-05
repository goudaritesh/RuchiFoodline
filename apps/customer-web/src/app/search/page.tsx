'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { ProductCard, ProductCardItem } from '@/components/ProductCard';

const QUICK_TERMS = [
  'Turmeric',
  'Biryani Masala',
  'Sambar',
  'Paneer',
  'Garam Masala',
  'Pasta',
  'Vermicelli',
  'Elaichi',
  'Tamarind',
  'Combo',
];

function SearchContent() {
  const sp = useSearchParams();
  const router = useRouter();
  const q = (sp.get('q') || '').trim();
  const [term, setTerm] = useState(q);

  useEffect(() => {
    setTerm(q);
  }, [q]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['search', q],
    queryFn: () =>
      apiFetch<{ items: ProductCardItem[]; meta?: { total: number } }>(
        `/products?${q ? `search=${encodeURIComponent(q)}&` : ''}limit=60`,
      ),
  });

  const submitSearch = (nextTerm: string) => {
    const clean = nextTerm.trim();
    router.push(clean ? `/search?q=${encodeURIComponent(clean)}` : '/search');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="rounded-3xl border border-[#E5CEC0] bg-white p-6 shadow-sm">
        <span className="text-[11px] font-bold uppercase tracking-widest text-[#00572B]">
          Catalog Search
        </span>
        <h1 className="mt-1 font-serif text-2xl font-bold text-[#8B0000] sm:text-3xl">
          {q ? `Search Results for "${q}"` : 'Search Ruchi Foodline Products'}
        </h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitSearch(term);
          }}
          className="mt-4 flex flex-wrap gap-2"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search spices, masalas, biryani, sambar, pasta, tea, SKU..."
              aria-label="Search Ruchi Foodline products"
              className="w-full rounded-full border border-[#E5CEC0] bg-[#FAF8F4] py-2.5 pl-10 pr-10 text-sm text-stone-900 focus:border-[#8B0000] focus:bg-white focus:outline-none"
            />
            {term && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setTerm('');
                  submitSearch('');
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:text-[#8B0000]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="rounded-full bg-[#C81017] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#8B0000]"
          >
            Search
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-stone-500 mr-1">Popular:</span>
          {QUICK_TERMS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setTerm(tag);
                submitSearch(tag);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                q.toLowerCase() === tag.toLowerCase()
                  ? 'bg-[#8B0000] text-white'
                  : 'border border-[#E5CEC0] bg-[#FAF8F4] text-stone-700 hover:border-[#8B0000] hover:text-[#8B0000]'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 animate-pulse rounded-2xl bg-[#F2EAE7]" />
          ))}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          Failed to search products: {(error as Error).message}
        </div>
      ) : !data?.items?.length ? (
        <div className="mt-6 rounded-2xl border border-[#E5CEC0] bg-white p-10 text-center text-stone-600">
          <p className="font-semibold text-stone-900">No matching products found for &quot;{q}&quot;.</p>
          <p className="mt-1 text-xs text-stone-500">
            Try searching by spice name (e.g. Turmeric, Biryani, Sambar, Elaichi, Vermicelli) or clear your filter.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-6 text-xs font-semibold text-stone-600">
            Showing {data.items.length} matching product{data.items.length === 1 ? '' : 's'}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading search...</div>}>
      <SearchContent />
    </Suspense>
  );
}
