import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const routes = ['', '/products', '/categories', '/about', '/contact', '/assistant', '/order-tracking'];
  return routes.map((route) => ({
    url: `${base}${route}`,
    lastModified: new Date(),
    changeFrequency: route === '/products' ? 'daily' : 'weekly',
    priority: route === '' ? 1.0 : 0.8,
  }));
}
