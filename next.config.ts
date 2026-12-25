import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir:
    process.env.HBI_E2E_MODE === "1"
      ? process.env.HBI_E2E_PORT
        ? `.next/e2e-${Number(process.env.HBI_E2E_PORT)}`
        : ".next/e2e"
      : ".next",
  turbopack: { root: process.cwd() },
  allowedDevOrigins: ["127.0.0.1"],
  // Capture the workstation without Next's development toolbar or its fonts.
  ...(process.env.HBI_E2E_MODE === "1" ? { devIndicators: false as const } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  typescript:
    process.env.HBI_E2E_MODE === "1" && process.env.HBI_E2E_PORT
      ? { tsconfigPath: "tsconfig.next-isolated.json" }
      : undefined,
  experimental: {
    typedEnv: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; media-src 'self' blob: https://*.r2.cloudflarestorage.com; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.r2.cloudflarestorage.com https://www.wikidata.org https://*.wikipedia.org; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none';",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
