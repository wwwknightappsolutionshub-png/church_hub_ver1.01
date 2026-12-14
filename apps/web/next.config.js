/** @type {import('next').NextConfig} */
// Standalone is required for Docker (infra/docker/Dockerfile.web). On Windows without
// Developer Mode, symlink creation fails during `next build` — use `pnpm build:local`.
const nextConfig = {
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  transpilePackages: ['@church-hub/shared-types'],
  ...(process.env.NEXT_STANDALONE !== '0' ? { output: 'standalone' } : {}),
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts', 'date-fns'],
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/dashboard/admin',
        destination: '/dashboard/shortpush',
        permanent: false,
      },
      {
        source: '/dashboard/platform',
        destination: '/dashboard/ops',
        permanent: true,
      },
      {
        source: '/dashboard/platform/:path*',
        destination: '/dashboard/ops/:path*',
        permanent: true,
      },
      {
        source: '/dashboard/follow-up',
        destination: '/dashboard/establishment',
        permanent: true,
      },
      {
        source: '/dashboard/follow-up/:path*',
        destination: '/dashboard/establishment/:path*',
        permanent: true,
      },
    ];
  },
  async headers() {
    const authNoStore = [
      { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ];
    const csp =
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: http://127.0.0.1:4000 http://localhost:4000; frame-ancestors 'self'; base-uri 'self'; form-action 'self'";
    return [
      { source: '/shortpush', headers: authNoStore },
      { source: '/shortpush/swift', headers: authNoStore },
      { source: '/comein', headers: authNoStore },
      { source: '/thanksforhelp', headers: authNoStore },
      { source: '/letsnotforget', headers: authNoStore },
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' }],
      },
      {
        source: '/outreach/capture',
        headers: [{ key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' }],
      },
    ];
  },
};

module.exports = nextConfig;
