import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: ".next-dashboard-final",
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "picsum.photos",
      },
    ],
  },
};

export default nextConfig;
