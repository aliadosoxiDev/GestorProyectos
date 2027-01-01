import "server-only";
import { z } from "zod";

/** Vacía cuenta como ausente: `.env.example` la trae sin valor. */
const opcional = z.preprocess((v) => (v === "" ? undefined : v), z.string().optional());

const VARIABLES_S3 = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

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

  // Archivos en un bucket compatible con S3, como Cloudflare R2 (ver docs/operaciones/archivos-en-r2.md).
  // Van todas o ninguna. Sin ellas los archivos están en Supabase Storage.
  S3_ENDPOINT: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
  S3_BUCKET: opcional,
  S3_ACCESS_KEY_ID: opcional,
  S3_SECRET_ACCESS_KEY: opcional,
  // R2 usa siempre `auto`.
  S3_REGION: z.preprocess((v) => (v === "" ? undefined : v), z.string().default("auto")),

  // Conector de Claude: ids de los clientes OAuth de Supabase que pueden usar /api/mcp, separados por
  // coma (ver docs/operaciones/conector-claude.md). Sin ninguno, el conector está apagado.
  MCP_CLIENTES: z.string().default(""),
  // Formularios de confirmación en el chat de Claude (elicitation, MCP 2026-07-28).
  // Apagado si no está o si es distinto de `true`.
  MCP_FORMULARIOS: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["true", "false"]).optional()),

  // Quiénes editan los datos de referencia (catálogo de requisitos y biblioteca). Sin lista, fuera de producción todos.
  ADMIN_EMAILS: z.string().default(""),

  // Avisos por correo a ADMIN_EMAILS cuando Hugo se queda sin servicio (ver docs/operaciones/hugo-no-responde.md).
  // Sin las dos no se envían. El remitente debe ser de un dominio verificado en Resend.
  RESEND_API_KEY: opcional,
  CORREO_ALERTAS_REMITENTE: opcional,

  // IA: `anthropic` (API de Claude), `deepinfra` (DeepSeek en DeepInfra) o
  // `local` (worker compatible con OpenAI en la red).
  IA_PROVEEDOR: z.enum(["anthropic", "deepinfra", "local"]).default("anthropic"),
  // Con `anthropic` es el proveedor. Con los demás solo se usa para el OCR de
  // PDF escaneados e imágenes: sin ella, esos documentos quedan sin texto.
  ANTHROPIC_API_KEY: z.string().optional(),
  DEEPINFRA_API_KEY: z.string().optional(),
  IA_LOCAL_URL: z.url().optional(),
  IA_LOCAL_API_KEY: z.string().optional(),
  // Búsqueda en internet de los modelos que no buscan solos (DeepSeek, worker
  // local): Tavily si hay llave, si no el SearXNG local (`pnpm searxng:start`).
  EMBEDDINGS_URL: z.url().optional(),
  EMBEDDINGS_MODELO: z.string().optional(),
  EMBEDDINGS_API_KEY: z.string().optional(),
  OCR_WEB: z.enum(["0", "1"]).optional(),
  TAVILY_API_KEY: z.string().optional(),
  // Fuera de producción se usa SearXNG aunque haya llave de Tavily. `tavily` o `searxng` lo fijan.
  BUSCADOR_WEB: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["tavily", "searxng"]).optional()),
  SEARXNG_URL: z.url().optional(),

  // Compilador LaTeX de Formulación (`pnpm latex:start` en local, servicio de Render en producción).
  // Sin URL no se puede armar el PDF del documento técnico.
  LATEX_URL: z.url().optional(),
  LATEX_TOKEN: z.string().optional(),

  // Imagen de Docker donde Hugo ejecuta Python (`pnpm codigo:construir`). Solo local.
  // Sin esta ni la siguiente, Hugo no tiene la herramienta ejecutarCodigo.
  CODIGO_IMAGEN: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^[a-z0-9][a-z0-9._/:-]*$/).optional()),
  // La misma imagen en el registro de Vercel, para ejecutar en Vercel Sandbox. Va fijada por
  // digest para que nadie la cambie sin un despliegue. Tiene prioridad sobre CODIGO_IMAGEN.
  CODIGO_VERCEL_IMAGEN: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^[a-z0-9][a-z0-9._/-]*@sha256:[a-f0-9]{64}$/, "Debe ser repositorio@sha256:<digest>").optional()),

  // Google Drive: JSON de la cuenta de servicio con que se leen las carpetas que el equipo
  // comparte (ver docs/operaciones/google-drive.md). Sin ella no se pueden vincular carpetas.
  GOOGLE_DRIVE_CREDENCIALES: z.string().optional(),
  // Google Picker (opcional): OAuth con alcance `drive.file` para elegir carpetas desde Drive
  // y compartirlas automáticamente con la cuenta de servicio.
  GOOGLE_DRIVE_CLIENT_ID: z.string().optional(),
  GOOGLE_DRIVE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_PICKER_API_KEY: z.string().optional(),
  // Vacía cuenta como ausente: `.env.example` la trae sin valor.
  GOOGLE_DRIVE_REDIRECT_URI: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),

  // Inngest (en desarrollo local el Dev Server no los necesita)
  INNGEST_EVENT_KEY: z.string().optional(),
  INNGEST_SIGNING_KEY: z.string().optional(),

  // Langfuse (opcional: sin llaves no se exportan trazas)
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_BASE_URL: z.url().optional(),
  // `true` manda prompts, documentos y respuestas también a un Langfuse remoto.
  // Sin ella, uno remoto solo recibe la medición. Ver src/lib/telemetria/sin-contenido.ts.
  LANGFUSE_CONTENIDO: z.enum(["true", "false"]).optional(),
}).superRefine((v, ctx) => {
  // A medias, los archivos se seguirían guardando en Supabase sin que nadie lo note.
  if (VARIABLES_S3.some((k) => v[k])) {
    for (const k of VARIABLES_S3.filter((k) => !v[k])) {
      ctx.addIssue({ code: "custom", path: [k], message: "Obligatoria si se define alguna de las variables S3_*" });
    }
  }
  if (v.IA_PROVEEDOR === "anthropic" && !v.ANTHROPIC_API_KEY) {
    ctx.addIssue({ code: "custom", path: ["ANTHROPIC_API_KEY"], message: "Obligatoria con IA_PROVEEDOR=anthropic" });
  }
  if (v.IA_PROVEEDOR === "deepinfra" && !v.DEEPINFRA_API_KEY) {
    ctx.addIssue({ code: "custom", path: ["DEEPINFRA_API_KEY"], message: "Obligatoria con IA_PROVEEDOR=deepinfra" });
  }
  if (v.CODIGO_IMAGEN && process.env.VERCEL) {
    ctx.addIssue({ code: "custom", path: ["CODIGO_IMAGEN"], message: "El sandbox de Docker no se usa en despliegues: usa CODIGO_VERCEL_IMAGEN" });
  }
  if (v.IA_PROVEEDOR === "local") {
    if (!v.IA_LOCAL_URL) {
      ctx.addIssue({ code: "custom", path: ["IA_LOCAL_URL"], message: "Obligatoria con IA_PROVEEDOR=local" });
    }
    // El worker local es solo para pruebas en la máquina del desarrollador.
    if (v.NODE_ENV === "production" && process.env.VERCEL) {
      ctx.addIssue({ code: "custom", path: ["IA_PROVEEDOR"], message: "El worker local no se usa en despliegues" });
    }
  }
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

const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION } = parsed.data;

export const env = {
  ...parsed.data,
  /** El bucket compatible con S3, o null si los archivos están en Supabase Storage. */
  s3:
    S3_ENDPOINT && S3_BUCKET && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY
      ? { endpoint: S3_ENDPOINT, region: S3_REGION, bucket: S3_BUCKET, accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY }
      : null,
  mcpClientes: lista(parsed.data.MCP_CLIENTES),
  mcpFormularios: parsed.data.MCP_FORMULARIOS === "true",
  adminEmails: lista(parsed.data.ADMIN_EMAILS),
};
