import path from "path";
import type { NextConfig } from "next";

const deps = process.env.JTR_DEPS || "/tmp/jtr-deps";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.JTR_EXPORT === "1" ? { output: "export" as const } : {}),
  webpack: (config) => {
    config.resolve.modules = ["node_modules", path.join(deps, "node_modules")];
    return config;
  },
};

export default nextConfig;
