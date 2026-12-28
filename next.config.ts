import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Never print action arguments (passwords, session challenges or reset tokens).
  logging: { serverFunctions: false, incomingRequests: { ignore: [/^\/passwordreset/] } },
  async headers() {
    return [{
      source: "/passwordreset",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }];
  },
  serverExternalPackages: ["@node-rs/argon2"],
  outputFileTracingIncludes: { "/*": ["./src/lib/binderscript/*.mjs"] },
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

