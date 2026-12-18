import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // El logo de Aliados que lleva el encabezado de las solicitudes de cotización (features/certificados/server/logos.ts).
  outputFileTracingIncludes: {
    "/api/inngest": ["src/features/certificados/server/logos/*.png"],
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
