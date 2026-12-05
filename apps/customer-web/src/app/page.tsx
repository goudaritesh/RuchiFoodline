'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronLeft, ChevronRight, ShieldCheck, Sparkles, Truck, Award } from 'lucide-react';
import { apiFetch, resolveImageUrl } from '@/lib/api';
import { ProductCard, ProductCardItem } from '@/components/ProductCard';

const HERO_SLIDES = [
  {
    image: '/images/ruchi/hero-banner-1.webp',
    eyebrow: 'Celebrating 50+ Years of Pure Taste Inspiration',
    title: 'Pure Spices, Authentic Masalas & Durum Pasta',
    subtitle: 'Crafted for everyday Indian kitchens — powered by FEFO freshness & smart AI pantry intelligence.',
    ctaText: 'Shop Pure Spices',
    ctaHref: '/products',
  },
  {
    image: '/images/ruchi/hero-banner-2.webp',
    eyebrow: 'Curated Kitchen Gift Boxes',
    title: 'Festive & Daily Essentials Spice Combos',
    subtitle: 'Handpicked turmeric, Kashmiri chilli, coriander, and blended masalas with bundle savings.',
    ctaText: 'Shop Combo Hampers',
    ctaHref: '/products?category=combo-hampers',
  },
  {
    image: '/images/ruchi/hero-banner-3.webp',
    eyebrow: '100% Durum Wheat Semolina',
    title: 'Gourmet Fusilli, Penne & Roasted Vermicelli',
    subtitle: 'Non-sticky, wholesome pasta and seviyan packs delivered fresh from our FEFO warehouses.',
    ctaText: 'Explore Pasta & Vermicelli',
    ctaHref: '/products?category=pasta-vermicelli',
  },
  {
    image: '/images/ruchi/hero-banner-4.webp',
    eyebrow: 'Wholesale & Direct-to-Kitchen',
    title: 'Aromatic Tea & Pantry Staples',
    subtitle: 'Assam CTC leaf tea, stone-milled besan, and natural jaggery powder at fair prices.',
    ctaText: 'Browse All Products',
    ctaHref: '/products',
  },
];

const HAMPER_SHOWCASE = [
  { title: 'Sattvik Festive Kit (11-in-1)', img: '/images/ruchi/prod-satvik-combo.webp', href: '/products?category=combo-hampers' },
  { title: 'Gourmet Pasta Hamper', img: '/images/ruchi/prod-pasta-hamper.webp', href: '/products?category=pasta-vermicelli' },
  { title: 'Whole Spices Hamper', img: '/images/ruchi/prod-whole-spices-hamper.webp', href: '/products?category=whole-spices' },
  { title: 'Swad Aur Sehat Ka Tofha', img: '/images/ruchi/prod-tofha-combo.webp', href: '/products?category=combo-hampers' },
];

export default function HomePage() {
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5500);
    return () => clearInterval(timer);
  }, []);

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['home-products'],
    queryFn: () => apiFetch<{ items: ProductCardItem[] }>('/products?limit=8&sort=featured'),
  });

  const { data: categories } = useQuery({
    queryKey: ['home-categories'],
    queryFn: () => apiFetch<any[]>('/categories'),
  });

  const { data: recData } = useQuery({
    queryKey: ['home-recommendations'],
    queryFn: () =>
      apiFetch<{ recommendations: any[]; strategy: string }>('/ai/recommendations', {
        method: 'POST',
        body: JSON.stringify({ limit: 4 }),
      }),
  });

  const slide = HERO_SLIDES[slideIdx];
  const storeJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'GroceryStore',
    name: 'Ruchi Foodline Portfolio Storefront',
    description: 'Portfolio grocery & spice commerce platform featuring pure spices, durum wheat pasta, vermicelli, and FEFO inventory intelligence.',
    url: 'http://localhost:3000',
  };

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(storeJsonLd) }}
      />
      {/* 1. Full-Bleed Hero Banner Carousel matching ruchifoodline.com */}
      <section className="relative overflow-hidden bg-[#2A0808] text-white">
        <div className="relative mx-auto max-w-7xl">
          <div className="grid items-center lg:grid-cols-12">
            <div className="z-10 px-6 py-12 sm:py-16 lg:col-span-6 lg:py-20">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold text-[#FFCB05]">
                <Award className="h-4 w-4" />
                {slide.eyebrow}
              </div>
              <h1 className="mt-4 font-serif text-3xl font-bold leading-tight sm:text-5xl">
                {slide.title}
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-stone-200 sm:text-base">
                {slide.subtitle}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={slide.ctaHref}
                  className="inline-flex items-center gap-2 rounded-full bg-[#ED1C24] px-6 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#c9151c]"
                >
                  {slide.ctaText} <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/assistant"
                  className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20"
                >
                  <Sparkles className="h-4 w-4 text-[#FFCB05]" /> AI Shopping Assistant
                </Link>
              </div>
            </div>

            <div className="relative lg:col-span-6">
              <div className="aspect-[16/10] w-full overflow-hidden lg:rounded-l-3xl">
                <img
                  src={slide.image}
                  alt={slide.title}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500"
                />
              </div>
            </div>
          </div>

          {/* Carousel Controls */}
          <div className="flex items-center justify-between px-6 pb-5 pt-2">
            <div className="flex gap-2">
              {HERO_SLIDES.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setSlideIdx(i)}
                  aria-label={`Slide ${i + 1}`}
                  className={`h-2 rounded-full transition-all ${i === slideIdx ? 'w-8 bg-[#FFCB05]' : 'w-2 bg-white/40'}`}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setSlideIdx((slideIdx - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
                className="rounded-full bg-white/15 p-2 hover:bg-white/25"
                aria-label="Previous Banner"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setSlideIdx((slideIdx + 1) % HERO_SLIDES.length)}
                className="rounded-full bg-white/15 p-2 hover:bg-white/25"
                aria-label="Next Banner"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Heritage & Trust Bar */}
      <section className="border-b border-[#E5CEC0] bg-[#F2EAE7]">
        <div className="mx-auto grid max-w-7xl items-center gap-4 px-4 py-5 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="flex items-center gap-3">
            <img src="/images/ruchi/ruchi-50yr-badge.webp" alt="50 Years Culinary Heritage Badge" loading="lazy" decoding="async" className="h-11 w-auto object-contain" />
            <div>
              <div className="text-xs font-bold text-[#8B0000]">50+ Years Culinary Inspiration</div>
              <div className="text-[11px] text-stone-600">Portfolio Storefront Demo</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-7 w-7 text-[#00572B]" />
            <div>
              <div className="text-xs font-bold text-stone-900">100% Pure &amp; FEFO Verified</div>
              <div className="text-[11px] text-stone-600">Expired batches automatically blocked</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Truck className="h-7 w-7 text-[#ED1C24]" />
            <div>
              <div className="text-xs font-bold text-stone-900">Free Delivery on ₹499+</div>
              <div className="text-[11px] text-stone-600">Real-time shipment tracking</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Sparkles className="h-7 w-7 text-[#EA6020]" />
            <div>
              <div className="text-xs font-bold text-stone-900">AI Pantry &amp; Spice Guide</div>
              <div className="text-[11px] text-stone-600">Use RUCHI10 for 10% OFF ₹299+</div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Shop by Category with Real Ruchi Category Photos */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex items-end justify-between border-b border-stone-200 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#ED1C24]">Explore Range</span>
            <h2 className="font-serif text-2xl font-bold text-stone-900 sm:text-3xl">Shop by Category</h2>
          </div>
          <Link href="/categories" className="text-xs font-bold text-[#8B0000] hover:underline">
            Show all categories &gt;
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7">
          {(categories || []).map((cat) => (
            <Link
              key={cat.id}
              href={`/products?category=${cat.slug}`}
              className="group flex flex-col items-center rounded-2xl border border-stone-200 bg-white p-3 text-center transition hover:border-[#ED1C24] hover:shadow-md"
            >
              <div className="relative aspect-square w-full shrink-0 overflow-hidden rounded-xl bg-[#F2EAE7]">
                <img
                  src={resolveImageUrl(cat.imageUrl)}
                  alt={`${cat.name} category`}
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-contain transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="mt-2.5 text-xs font-bold text-stone-900 group-hover:text-[#8B0000]">{cat.name}</div>
              <div className="text-[11px] text-stone-500">{cat._count?.products ?? 0} products</div>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Best Sellers & Featured Products */}
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="flex items-end justify-between border-b border-stone-200 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#00572B]">Kitchen Favorites</span>
            <h2 className="font-serif text-2xl font-bold text-stone-900 sm:text-3xl">Best Sellers &amp; Pure Spices</h2>
          </div>
          <Link href="/products" className="text-xs font-bold text-[#8B0000] hover:underline">
            Show all products &gt;
          </Link>
        </div>

        {isLoading ? (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-80 animate-pulse rounded-2xl bg-stone-200" />
            ))}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {(productsData?.items || []).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      {/* 5. Curated Hampers & Gift Combos */}
      <section className="mt-10 bg-[#F2EAE7] py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#8B0000]">Curated Gift Boxes</span>
            <h2 className="mt-1 font-serif text-2xl font-bold text-stone-900 sm:text-3xl">
              Festive &amp; Family Spice Hampers
            </h2>
          </div>
          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {HAMPER_SHOWCASE.map((h) => (
              <Link
                key={h.title}
                href={h.href}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#E5CEC0] bg-white shadow-sm transition hover:shadow-lg"
              >
                <div className="relative aspect-square w-full shrink-0 overflow-hidden bg-white">
                  <div className="absolute inset-0 flex items-center justify-center p-3">
                    <img
                      src={h.img}
                      alt={h.title}
                      loading="lazy"
                      decoding="async"
                      className="max-h-full max-w-full object-contain transition duration-300 group-hover:scale-105"
                    />
                  </div>
                </div>
                <div className="mt-auto bg-[#8B0000] px-4 py-3 text-center text-xs font-bold text-white">
                  {h.title} →
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Brand Story Split Banner matching ruchifoodline.com */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid items-center gap-8 overflow-hidden rounded-3xl border border-[#E5CEC0] bg-white p-6 sm:p-10 lg:grid-cols-2">
          <div>
            <span className="rounded-full bg-[#F2EAE7] px-3 py-1 text-xs font-bold text-[#8B0000]">
              Our Culinary Architecture
            </span>
            <h2 className="mt-3 font-serif text-2xl font-bold text-stone-900 sm:text-4xl">
              From Aroma-Rich Spices to AI-Powered Supply Intelligence
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-stone-600">
              This portfolio storefront combines Ruchi Foodline&apos;s traditional spice &amp; pasta catalog aesthetic with enterprise-grade NestJS transactions, PostgreSQL FEFO batch expiry control, B2B distributor wholesale ordering, and Python ML business intelligence.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/about"
                className="rounded-full bg-[#8B0000] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#ED1C24]"
              >
                Know more
              </Link>
              <a
                href={process.env.NEXT_PUBLIC_ADMIN_URL || 'http://localhost:3001'}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-stone-300 px-6 py-2.5 text-xs font-bold text-stone-800 hover:border-[#8B0000]"
              >
                Open Admin &amp; BI Portal
              </a>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl">
            <img
              src="/images/ruchi/cat-all-products.webp"
              alt="Ruchi Foodline Spices, Masalas, and Pantry Collection"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* 7. AI Recommendations Section */}
      {recData?.recommendations?.length ? (
        <section className="mx-auto max-w-7xl px-4 pb-6 sm:px-6">
          <div className="rounded-2xl border border-[#E5CEC0] bg-[#F2EAE7]/70 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#ED1C24]" />
                <h2 className="font-serif text-xl font-bold text-[#8B0000]">AI Recommended For Your Kitchen</h2>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-stone-600">
                Strategy: {recData.strategy}
              </span>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {recData.recommendations.map((rec) => (
                <Link
                  key={rec.product_id}
                  href={`/products/${rec.product_id}`}
                  className="rounded-xl border border-stone-200 bg-white p-4 transition hover:border-[#ED1C24]"
                >
                  <div className="text-[11px] font-semibold uppercase text-[#00572B]">{rec.category_name}</div>
                  <div className="mt-1 font-serif font-bold text-stone-900">{rec.name}</div>
                  <div className="mt-1 text-sm font-bold text-[#8B0000]">₹{Number(rec.base_price).toFixed(0)}</div>
                  <div className="mt-2 text-[11px] text-stone-500">{rec.reason}</div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
