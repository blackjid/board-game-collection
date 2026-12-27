import type { NextConfig } from "next";

// headers() is evaluated by `next build` (and `next dev`), not at server start
const isDev = process.env.NODE_ENV !== "production";

// Report-Only: violations show up in the browser console, nothing is blocked.
// Next and next-themes use inline scripts, React/Leaflet/Base UI inline styles.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // BGG art (next/image and direct), map tiles, Leaflet marker icons
  "img-src 'self' data: blob: https://cf.geekdo-images.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://unpkg.com",
  "font-src 'self'",
  // 'self' covers the Socket.IO websocket on the same host
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Share tokens are in URLs. Map tiles override this (components/MapPicker.tsx)
  { key: "Referrer-Policy", value: "same-origin" },
  // frame-ancestors is ignored in a Report-Only policy, so it is enforced here
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
  {
    key: "Permissions-Policy",
    value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
  },
  // 30 days, this host only: easy to back out of
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=2592000" }]),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },

  // Allow BGG images
  images: {
    // Resized images on disk. The default is half of the free disk space
    maximumDiskCacheSize: 500 * 1024 * 1024,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cf.geekdo-images.com",
        pathname: "/**",
      },
    ],
  },

  // Exclude heavy server-only packages from bundling
  // This significantly speeds up compilation by not processing these large packages
  serverExternalPackages: ["prisma", "@prisma/client", "@prisma/adapter-libsql"],

  // Instrumentation is enabled by default in Next.js 15+
};

export default nextConfig;
