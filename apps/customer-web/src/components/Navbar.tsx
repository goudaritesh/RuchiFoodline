'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShoppingCart, Heart, Search, Sparkles, User, Menu, X, ChevronDown } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

const SHOP_CATEGORIES = [
  { label: 'All Products', href: '/products' },
  { label: 'Basic Spices', href: '/products?category=basic-spices' },
  { label: 'Whole Spices', href: '/products?category=whole-spices' },
  { label: 'Blended Masalas', href: '/products?category=blended-masalas' },
  { label: 'Pasta & Vermicelli', href: '/products?category=pasta-vermicelli' },
  { label: 'Tea Products', href: '/products?category=tea-beverages' },
  { label: 'Pantry Essentials', href: '/products?category=pantry-essentials' },
  { label: 'Combo Hampers', href: '/products?category=combo-hampers' },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const [search, setSearch] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const router = useRouter();

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!search.trim()) return;
    router.push(`/search?q=${encodeURIComponent(search.trim())}`);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white shadow-sm">
      {/* Top Announcement Bar */}
      <div className="bg-[#8B0000] px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-white sm:text-xs">
        <span className="font-semibold text-[#FFCB05]">FREE SHIPPING</span> on orders ₹499+ &nbsp;|&nbsp; Code:{' '}
        <code className="rounded bg-white/15 px-1.5 py-0.5 font-bold text-[#FFCB05]">RUCHI10</code> (10% OFF ₹299+) &nbsp;|&nbsp;
        <span className="opacity-90">Portfolio Demo Storefront</span>
      </div>

      {/* Main Header Row - strictly single-line & vertically centered */}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand Logo */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24] rounded-lg">
          <img
            src="/images/ruchi/ruchi-logo.webp"
            alt="Ruchi Foodline Logo"
            width={44}
            height={40}
            className="h-10 w-auto object-contain"
          />
          <div className="hidden border-l border-stone-200 pl-2.5 leading-tight sm:block">
            <div className="whitespace-nowrap font-serif text-sm font-bold text-[#8B0000]">Ruchi Foodline</div>
            <div className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#00572B]">
              Pure Spices • Demo
            </div>
          </div>
        </Link>

        {/* Primary Navigation */}
        <nav aria-label="Main navigation" className="hidden items-center gap-4 text-[13px] font-semibold text-stone-800 lg:flex xl:gap-5">
          <Link href="/" className="whitespace-nowrap rounded px-1 py-2 transition hover:text-[#ED1C24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24]">
            Home
          </Link>

          <div
            className="relative"
            onMouseEnter={() => setShopOpen(true)}
            onMouseLeave={() => setShopOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setShopOpen(false);
            }}
          >
            <div className="inline-flex items-center">
              <Link
                href="/products"
                className="whitespace-nowrap rounded py-2 pl-1 transition hover:text-[#ED1C24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24]"
              >
                Shop
              </Link>
              <button
                type="button"
                aria-label="Toggle Shop categories menu"
                aria-expanded={shopOpen}
                aria-haspopup="menu"
                onClick={() => setShopOpen((o) => !o)}
                className="ml-0.5 rounded p-1 text-stone-700 hover:text-[#ED1C24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ED1C24]"
              >
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
            {shopOpen && (
              <div role="menu" className="absolute left-0 top-full w-52 rounded-xl border border-stone-200 bg-white py-2 shadow-xl">
                {SHOP_CATEGORIES.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setShopOpen(false)}
                    className="block px-4 py-2 text-xs font-medium text-stone-800 hover:bg-[#F2EAE7] hover:text-[#8B0000] focus-visible:bg-[#F2EAE7] focus-visible:outline-none"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link href="/categories" className="whitespace-nowrap py-2 transition hover:text-[#ED1C24]">
            Categories
          </Link>
          <a
            href={process.env.NEXT_PUBLIC_DISTRIBUTOR_URL || 'http://localhost:3002'}
            target="_blank"
            rel="noreferrer"
            className="whitespace-nowrap py-2 transition hover:text-[#ED1C24]"
          >
            Bulk Order
          </a>
          <Link href="/about" className="whitespace-nowrap py-2 transition hover:text-[#ED1C24]">
            About Us
          </Link>
          <Link href="/order-tracking" className="whitespace-nowrap py-2 transition hover:text-[#ED1C24]">
            Track Order
          </Link>
          <Link
            href="/assistant"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#F2EAE7] px-3 py-1.5 text-xs font-semibold text-[#8B0000] transition hover:bg-[#E5CEC0]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#ED1C24]" />
            <span>AI Assistant</span>
          </Link>
        </nav>

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <form onSubmit={onSearch} className="hidden w-40 lg:flex xl:w-52">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search products"
                placeholder="Search spices, pasta..."
                className="h-9 w-full rounded-full border border-stone-300 bg-stone-50 pl-8 pr-3 text-xs focus:border-[#ED1C24] focus:bg-white focus:outline-none"
              />
            </div>
          </form>

          <Link
            href="/search"
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-700 transition hover:bg-[#F2EAE7] hover:text-[#ED1C24] lg:hidden"
            aria-label="Search"
          >
            <Search className="h-4 w-4" />
          </Link>

          <Link
            href="/wishlist"
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-700 transition hover:bg-[#F2EAE7] hover:text-[#ED1C24]"
            aria-label="Wishlist"
          >
            <Heart className="h-4 w-4" />
          </Link>

          <Link
            href="/cart"
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-700 transition hover:bg-[#F2EAE7] hover:text-[#ED1C24]"
            aria-label="Cart"
          >
            <ShoppingCart className="h-4 w-4" />
          </Link>

          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/account"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-300 px-3 text-xs font-semibold text-stone-800 transition hover:border-[#ED1C24] hover:text-[#8B0000]"
              >
                <User className="h-3.5 w-3.5 shrink-0 text-[#8B0000]" />
                <span>{user.fullName.split(' ')[0]}</span>
              </Link>
              <button
                onClick={() => logout()}
                className="inline-flex h-9 items-center whitespace-nowrap px-2 text-xs font-medium text-stone-500 transition hover:text-[#ED1C24]"
              >
                Logout
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="hidden h-9 items-center justify-center whitespace-nowrap rounded-full bg-[#ED1C24] px-4 text-xs font-semibold text-white transition hover:bg-[#8B0000] sm:inline-flex"
            >
              Sign In
            </Link>
          )}

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-700 lg:hidden"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-stone-200 bg-white px-4 py-4 lg:hidden">
          <form onSubmit={onSearch} className="mb-3 flex gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="flex-1 rounded-full border border-stone-300 px-3.5 py-2 text-sm"
            />
            <button className="rounded-full bg-[#ED1C24] px-4 py-2 text-sm font-semibold text-white">Go</button>
          </form>
          <div className="grid grid-cols-2 gap-2 text-sm font-medium">
            <Link href="/products" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F2EAE7]">Shop All</Link>
            <Link href="/categories" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F2EAE7]">Categories</Link>
            <Link href="/assistant" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F2EAE7]">AI Assistant</Link>
            <Link href="/order-tracking" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F2EAE7]">Track Order</Link>
            <Link href="/orders" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F2EAE7]">Order History</Link>
            <Link href="/account" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-[#F2EAE7]">{user ? 'My Account' : 'Sign In'}</Link>
          </div>
        </div>
      )}
    </header>
  );
}
