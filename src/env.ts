import "server-only";
import { z } from "zod";

/**
 * Variables de entorno del servidor, validadas una sola vez al arrancar.
 * Si falta alguna, la app falla rápido con un mensaje claro en lugar de
 * romperse en tiempo de ejecución.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Postgres (Supabase). Usar el pooler en modo transaction (puerto 6543).
  DATABASE_URL: z.url(),

  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  SUPABASE_STORAGE_BUCKET: z.string().default("documentos"),

  // Acceso: solo correos o dominios autorizados (separados por coma).
  ALLOWED_EMAILS: z.string().default(""),
  ALLOWED_EMAIL_DOMAINS: z.string().default(""),

  // IA
  ANTHROPIC_API_KEY: z.string().min(1),

  // Inngest (en desarrollo local el Dev Server no los necesita)
  INNGEST_EVENT_KEY: z.string().optional(),
  INNGEST_SIGNING_KEY: z.string().optional(),

  // Langfuse (opcional: sin llaves no se exportan trazas)
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_BASE_URL: z.url().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Variables de entorno inválidas:", z.treeifyError(parsed.error));
  throw new Error("Variables de entorno inválidas. Revisa .env.local contra .env.example");
}

const lista = (valor: string) =>
  valor
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);

export const env = {
  ...parsed.data,
  allowedEmails: lista(parsed.data.ALLOWED_EMAILS),
  allowedEmailDomains: lista(parsed.data.ALLOWED_EMAIL_DOMAINS),
};
