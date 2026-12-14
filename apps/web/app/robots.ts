import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/about', '/blog'],
      disallow: [
        '/dashboard',
        '/shortpush',
        '/comein',
        '/thanksforhelp',
        '/letsnotforget',
        '/api',
      ],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
