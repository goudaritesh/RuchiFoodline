import type { Metadata } from 'next';
import { Inter, Playfair_Display, Poppins } from 'next/font/google';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';
import { Providers } from '@/components/Providers';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', display: 'swap' });
const poppins = Poppins({ weight: ['400', '500', '600', '700'], subsets: ['latin'], variable: '--font-poppins', display: 'swap' });

export const metadata: Metadata = {
  title: {
    default: 'Ruchi Foodline – Pure Spices, Pasta & Pantry Store (Portfolio)',
    template: '%s | Ruchi Foodline Portfolio',
  },
  description:
    'Independent portfolio grocery & spice commerce storefront featuring pure turmeric, Kashmiri chilli, blended masalas, durum wheat pasta, vermicelli, FEFO batch freshness, and an AI shopping assistant.',
  keywords: ['Indian spices', 'turmeric powder', 'Kashmiri chilli', 'durum pasta', 'vermicelli', 'grocery commerce', 'FEFO inventory'],
  openGraph: {
    title: 'Ruchi Foodline – AI Commerce & Pantry Store (Portfolio)',
    description: 'Pure spices, pasta, vermicelli, and pantry staples with FEFO freshness & AI assistance.',
    type: 'website',
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable} ${poppins.variable}`}>
      <body className="min-h-screen flex flex-col font-sans bg-[#FAF8F4] text-stone-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#8B0000] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        <Providers>
          <Navbar />
          <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
