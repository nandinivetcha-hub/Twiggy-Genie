import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: "/api/mcp",
        destination: "/mcp",
      },
    ];
  },
};

export default nextConfig;
