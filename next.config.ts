import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev only: also serve dev scripts when the app is opened at 127.0.0.1 (otherwise the page never hydrates).
  allowedDevOrigins: ["127.0.0.1"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "avatars.githubusercontent.com" }],
  },
};

export default nextConfig;
