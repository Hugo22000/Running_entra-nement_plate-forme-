import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep Prisma (and its generated client) out of the client/edge bundle so the
  // large generated files are never split into browser chunks.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  experimental: {
    // The experimental Turbopack dev filesystem cache can serve stale/missing
    // chunk manifests after file syncs, which surfaces in the browser as
    // `ChunkLoadError: Failed to load chunk .../hmr-client.ts`. Disable it so
    // HMR chunks are always generated fresh and load reliably.
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
