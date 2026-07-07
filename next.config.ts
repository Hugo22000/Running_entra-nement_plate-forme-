import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep Prisma (and its generated client) out of the client/edge bundle so the
  // large generated files are never split into browser chunks.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
};

export default nextConfig;
