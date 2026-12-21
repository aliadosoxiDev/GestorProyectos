import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // El logo de Aliados Oxi para los documentos de Hugo y las solicitudes de cotización.
  outputFileTracingIncludes: {
    "/api/inngest": ["src/lib/documentos/aliados.png"],
    "/api/chat": ["src/lib/documentos/aliados.png"],
  },
  partialPrefetching: true,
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
