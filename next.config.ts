import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Los logos institucionales (Aliados Oxi y SMP ProRisaralda) para los documentos de Hugo y las solicitudes de cotización.
  outputFileTracingIncludes: {
    "/api/inngest": ["src/lib/documentos/aliados.png", "src/lib/documentos/smp.png"],
    // La extensión de Chrome que se descarga desde la app.
    "/api/cargue-mga/extension": ["extension/**/*"],
    "/api/chat": ["src/lib/documentos/aliados.png", "src/lib/documentos/smp.png"],
  },
  partialPrefetching: true,
  // Las páginas por etapa pasaron a ser carpetas del escritorio del proyecto.
  redirects: async () => [
    { source: "/proyectos/:id/ideacion", destination: "/proyectos/:id/idea", permanent: false },
    { source: "/proyectos/:id/estructuracion", destination: "/proyectos/:id/evaluacion", permanent: false },
    { source: "/proyectos/:id/formulacion", destination: "/proyectos/:id/documento", permanent: false },
    { source: "/proyectos/:id/mga/modelo", destination: "/proyectos/:id/mga/identificacion", permanent: false },
    { source: "/proyectos/:id/mga/evaluacion-economica", destination: "/proyectos/:id/mga/evaluacion", permanent: false },
  ],
  // El descubrimiento de OAuth del conector de Claude va en una ruta fija, con la del servidor MCP al final.
  rewrites: async () => [{ source: "/.well-known/oauth-protected-resource/api/mcp", destination: "/api/mcp/recurso" }],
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
