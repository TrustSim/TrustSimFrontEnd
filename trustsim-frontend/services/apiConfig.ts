export const getApiBaseUrl = () => {
  // Khi bật proxy same-site qua Next.js rewrites, mọi request /api/* đi cùng origin để cookie HttpOnly luôn là first-party.
  if (typeof window !== "undefined" && process.env.NEXT_PUBLIC_USE_API_PROXY === "true") {
    return "";
  }

  const envUrl = process.env.NEXT_PUBLIC_API_URL;

  if (envUrl) {
    return envUrl.replace(/\/api\/?$/i, "").replace(/\/+$/, "");
  }

  return typeof window !== "undefined" && window.location.protocol === "https:"
    ? "https://localhost:7120"
    : "http://localhost:5130";
};

