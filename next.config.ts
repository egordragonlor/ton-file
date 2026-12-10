import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Packages that must stay on the Node.js server runtime
  serverExternalPackages: ["file-type"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // The app is embedded by Telegram clients (web.telegram.org uses an iframe)
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        // private transfer links must never be indexed
        source: "/t/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/d/:slug", destination: "/t/:slug", permanent: false },
      { source: "/deals", destination: "/", permanent: false },
      { source: "/deals/new", destination: "/new", permanent: false },
      { source: "/deals/:id", destination: "/transfers/:id", permanent: false },
    ];
  },
};

export default nextConfig;
