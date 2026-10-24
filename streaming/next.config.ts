import type { NextConfig } from 'next';

/**
 * Security headers.
 *
 * The Content-Security-Policy is deliberately explicit about what the browser
 * may load. Two parts of it are worth explaining:
 *
 *  - `script-src` allows `'unsafe-inline'`. Next.js ships its hydration
 *    payload as inline scripts, and a nonce-based policy would force every
 *    page to be rendered dynamically. `docs/SERVER.md` describes the stricter
 *    nonce variant for a deployment that wants it.
 *  - `media-src` and `connect-src` allow `https:` because the media manifest
 *    points at licensed origins that change per deployment, and hls.js loads
 *    segments with `XMLHttpRequest` (which is `connect-src`, not `media-src`).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://image.tmdb.org",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' https:",
  "font-src 'self' data:",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

const isProduction = process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  images: {
    // Remote artwork hosts are allow-listed here and centrally in
    // src/components/artwork.tsx. Remote images are rendered as plain <img>
    // elements so the provider CDN does the resizing; this block exists for
    // anyone who switches to next/image.
    remotePatterns: [
      { protocol: 'https', hostname: 'image.tmdb.org', pathname: '/**' },
    ],
  },
  experimental: {
    // The proxy buffers request bodies so both it and the route handler can
    // read them. The application only accepts small JSON bodies, so the
    // buffer is capped well below the 10MB default.
    proxyClientMaxBodySize: '1mb',
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), interest-cohort=(), payment=(), usb=()',
          },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          ...(isProduction
            ? [
                {
                  key: 'Strict-Transport-Security',
                  value: 'max-age=63072000; includeSubDomains',
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default nextConfig;
