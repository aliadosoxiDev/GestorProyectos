import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Frontera cliente/servidor. Estas carpetas pueden terminar en el bundle
    // del navegador, así que no importan módulos de servidor. `import
    // "server-only"` ya rompe el build en ese caso; esta regla avisa antes (en
    // el editor) y cubre `@/db/schema`, que no lleva "server-only" porque
    // drizzle-kit y el seed lo importan fuera de Next.
    //
    // Los `import type` sí se permiten: se borran al compilar.
    // `actions.ts` queda fuera porque es "use server": corre en el servidor
    // aunque lo importe un componente cliente.
    files: [
      "src/components/**/*.{ts,tsx}",
      "src/features/*/*.{ts,tsx}",
      "src/features/*/components/**/*.{ts,tsx}",
      "src/hooks/**/*.{ts,tsx}",
      "src/features/*/domain/**/*.{ts,tsx}",
      "src/features/*/hooks/**/*.{ts,tsx}",
    ],
    ignores: ["src/features/*/actions.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/features/*/data/*",
                "@/features/*/server/*",
                "**/data/*",
                "**/server/*",
                "@/db",
                "@/db/*",
                "@/env",
                "@/inngest/*",
                "@/lib/ai/*",
                "@/lib/ai/**",
                "@/lib/documentos/*",
                "@/lib/auth",
                "@/lib/rol-de-correo",
                "@/lib/storage",
                "@/lib/supabase/server",
                "@/lib/supabase/admin",
                "@/lib/telemetria/*",
              ],
              allowTypeImports: true,
              message:
                "Módulo de servidor importado desde código que puede ir al navegador. Pasa los datos por props o por una Server Action (actions.ts); los tipos compartidos van en schemas.ts/types.ts.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"]),
]);

export default eslintConfig;
