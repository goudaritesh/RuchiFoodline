import Link from 'next/link';

export function Footer() {
  return (
    <footer className="mt-16 bg-[#2A0808] text-stone-200">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-3">
            <img src="/images/ruchi/ruchi-logo.webp" alt="Ruchi Foodline Brand Logo" loading="lazy" className="h-10 w-auto rounded bg-white p-1" />
            <img src="/images/ruchi/ruchi-50yr-badge.webp" alt="50 Years Culinary Heritage Badge" loading="lazy" className="h-10 w-auto object-contain" />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-stone-300">
            Independent portfolio commerce &amp; AI intelligence platform inspired by Ruchi Foodline&apos;s culinary heritage. Not official company software.
          </p>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#FFCB05]">Shop Categories</h4>
          <ul className="mt-3 space-y-2 text-sm text-stone-300">
            <li><Link href="/products?category=basic-spices" className="hover:text-white">Basic Spices</Link></li>
            <li><Link href="/products?category=whole-spices" className="hover:text-white">Whole Spices</Link></li>
            <li><Link href="/products?category=blended-masalas" className="hover:text-white">Blended Masalas</Link></li>
            <li><Link href="/products?category=pasta-vermicelli" className="hover:text-white">Pasta &amp; Vermicelli</Link></li>
            <li><Link href="/products?category=combo-hampers" className="hover:text-white">Combo Hampers</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#FFCB05]">Customer Care</h4>
          <ul className="mt-3 space-y-2 text-sm text-stone-300">
            <li><Link href="/account" className="hover:text-white">My Account</Link></li>
            <li><Link href="/orders" className="hover:text-white">Order History</Link></li>
            <li><Link href="/order-tracking" className="hover:text-white">Track Your Order</Link></li>
            <li><Link href="/addresses" className="hover:text-white">Saved Addresses</Link></li>
            <li><Link href="/contact" className="hover:text-white">Contact Us</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#FFCB05]">Ecosystem Portals</h4>
          <ul className="mt-3 space-y-2 text-sm text-stone-300">
            <li><Link href="/about" className="hover:text-white">About This Project</Link></li>
            <li><Link href="/assistant" className="hover:text-white">AI Shopping Assistant</Link></li>
            <li><a href={process.env.NEXT_PUBLIC_ADMIN_URL || 'http://localhost:3001'} target="_blank" rel="noreferrer" className="hover:text-white">Admin &amp; Inventory BI</a></li>
            <li><a href={process.env.NEXT_PUBLIC_DISTRIBUTOR_URL || 'http://localhost:3002'} target="_blank" rel="noreferrer" className="hover:text-white">Bulk Order / Distributor</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-stone-400">
        Ruchi Foodline Portfolio Demonstration • Free shipping ₹499+ • Coupons: <code className="text-[#FFCB05]">RUCHI10</code>, <code className="text-[#FFCB05]">WELCOME50</code>
      </div>
    </footer>
  );
}
