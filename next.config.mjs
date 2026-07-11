/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Media can be large (audio/images); allow generous body size on server actions/routes.
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
  eslint: {
    // Lint is run explicitly via `npm run lint`; don't fail production builds on style-only rules.
    ignoreDuringBuilds: false,
  },
  // Baseline security headers applied to every response.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
