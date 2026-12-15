import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Los agentes leen la biblioteca de referencia del disco (`src/features/referencia/server/referencia.ts`).
  // La ruta se arma en ejecución, así que el trazado no la ve sola.
  outputFileTracingIncludes: {
    "/api/inngest": ["./contenido/referencia/textos/**/*.md"],
    "/api/proyectos/*/chat": ["./contenido/referencia/textos/**/*.md"],
    "/api/chat": ["./contenido/referencia/textos/**/*.md"],
    // El visor de la pantalla de requisitos muestra la lista y la normativa de donde salen.
    "/requisitos": ["./contenido/referencia/textos/**/*.md"],
    // La biblioteca muestra el texto extraído de cualquier archivo de la ART.
    "/biblioteca": ["./contenido/referencia/textos/**/*.md"],
    // El respaldo de miniaturas lee la primera página o tabla del texto extraído.
    "/api/referencia/*/miniatura": ["./contenido/referencia/textos/**/*.md"],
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
