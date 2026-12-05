import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/products', '/categories', '/about', '/contact'],
      disallow: ['/account', '/cart', '/checkout', '/payment', '/orders', '/addresses'],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
