import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Los logos institucionales (Aliados Oxi y SMP ProRisaralda) para los documentos de Hugo y las solicitudes de cotización.
  outputFileTracingIncludes: {
    "/api/inngest": ["src/lib/documentos/aliados.png", "src/lib/documentos/smp.png"],
    "/api/chat": ["src/lib/documentos/aliados.png", "src/lib/documentos/smp.png"],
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
