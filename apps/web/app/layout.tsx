import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';
import { getSiteUrl } from '@/lib/site-url';
import { MARKETING_DESCRIPTION, MARKETING_TITLE } from '@/lib/marketing-seo';

/** Runtime Google Fonts — avoids next/font build-time fetch (VPS builds often block fonts.gstatic.com). */
const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Anek+Latin:wght@300;400;500;600;700&family=Montserrat:wght@400;500;600;700;800&display=swap';

const siteUrl = getSiteUrl();
const title = MARKETING_TITLE;
const description = MARKETING_DESCRIPTION;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: title,
    template: '%s · Church_Hub',
  },
  description,
  applicationName: 'Church_Hub',
  keywords: [
    'church management software',
    'church membership system',
    'discipleship follow-up',
    'evangelism CRM',
    'church PWA',
    'ministry platform',
  ],
  authors: [{ name: 'Church_Hub' }],
  creator: 'Church_Hub',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Church_Hub' },
  icons: {
    icon: [
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteUrl,
    siteName: 'Church_Hub',
    title,
    description,
    images: [
      {
        // Static PNG first (reliable when nginx proxies /images/ to Next).
        url: '/images/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Church_Hub OS — Evangelism, follow-up, membership & ministry in one place',
        type: 'image/png',
      },
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Church_Hub OS — Evangelism, follow-up, membership & ministry in one place',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [`${siteUrl}/images/og-image.png`, `${siteUrl}/opengraph-image`],
  },
  alternates: {
    canonical: '/',
  },
};

export const viewport: Viewport = {
  themeColor: '#312e81',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

/** App uses client providers (theme, react-query); avoid broken SSG prerender at build time. */
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href={GOOGLE_FONTS_HREF} rel="stylesheet" />
      </head>
      <body className="font-sans antialiased overscroll-none">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
