import type { NextConfig } from "next";

const apiProxyTarget = (
  process.env.API_PROXY_TARGET ||
  process.env.NEXT_PUBLIC_API_URL ||
  ""
)
  .replace(/\/api\/?$/i, "")
  .replace(/\/+$/, "");

const useApiProxy = process.env.NEXT_PUBLIC_USE_API_PROXY === "true" && Boolean(apiProxyTarget);

const nextConfig: NextConfig = {
  async rewrites() {
    if (!useApiProxy) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${apiProxyTarget}/api/:path*`,
      },
      {
        source: "/hubs/:path*",
        destination: `${apiProxyTarget}/hubs/:path*`,
      },
    ];
  },
};

export default nextConfig;
