# Gestor de Proyectos — Aliados Oxi

Herramienta interna para formular proyectos de inversión pública (MGA) con agentes de IA.
Primera línea: **Obras por Impuestos para la Reconstrucción**.

## Stack

| Capa | Herramienta |
|---|---|
| App | Next.js 16 (App Router, Cache Components) + Tailwind 4 |
| Datos | Supabase Postgres + **Drizzle ORM** (migraciones con `drizzle-kit`) |
| Auth y archivos | Supabase Auth (Google) + Supabase Storage (bucket privado) |
| IA | AI SDK 7 + `@ai-sdk/anthropic` (Claude Sonnet 5.5 / Haiku 5.5) |
| Orquestación | Inngest (pasos durables, reintentos, revisión humana) |
| Observabilidad | Langfuse vía OpenTelemetry |

## Estructura

```
src/
  app/                      Rutas (login, proyectos, /api/inngest)
  db/schema.ts              Esquema Drizzle (fuente de verdad de la BD)
  features/
    proyectos/              Server Actions, consultas y validaciones (Zod)
    evaluaciones/           Agente evaluador de completitud
  inngest/                  Cliente, eventos tipados y funciones (pipeline)
  lib/
    ai/models.ts            Modelo por rol de agente (cambiar proveedor aquí)
    auth.ts                 requireUser(): sesión + lista de correos autorizados
    supabase/               Clientes server / browser / admin
    telemetry.ts            Langfuse + OpenTelemetry
  proxy.ts                  Refresco de sesión y redirección a /login
data/requisitos/            Catálogo de requisitos por modalidad (JSON)
drizzle/                    Migraciones SQL generadas
scripts/seed.ts             Carga requisitos y crea el bucket
```

## Puesta en marcha

1. **Supabase**: crea el proyecto y activa el proveedor Google en *Authentication → Providers*.
   Agrega `http://localhost:3000/auth/callback` a las URLs de redirección.
2. **Variables**: `cp .env.example .env.local` y complétalas.
3. **Base de datos**:
   ```bash
   pnpm install
   pnpm db:migrate     # aplica drizzle/*.sql
   pnpm db:seed        # carga data/requisitos y crea el bucket privado
   ```
4. **Desarrollo** (dos terminales):
   ```bash
   pnpm dev
   pnpm inngest:dev    # Dev Server de Inngest en http://localhost:8288
   ```

## Flujo actual (hito 1)

1. Crear proyecto → subir expediente (directo del navegador a Storage con URL firmada).
2. *Evaluar completitud* → evento `evaluacion/solicitada` → función Inngest `evaluar-completitud`:
   - descarga los documentos y llama al agente evaluador (salida estructurada con Zod),
   - guarda un veredicto por requisito, riesgos y borrador de carta a la entidad,
   - **se pausa** hasta que alguien apruebe o rechace (`evaluacion/revisada`).

## Convenciones

- **Acceso a datos solo en el servidor** con Drizzle. Toda consulta o acción llama
  primero a `requireUser()`. Las tablas tienen RLS activo sin políticas, así que la
  llave pública de Supabase no puede leerlas.
- **Cambios de esquema**: edita `src/db/schema.ts` → `pnpm db:generate` → revisa el SQL → `pnpm db:migrate`.
  No uses `supabase migration`.
- **IA**: los modelos se eligen por rol en `src/lib/ai/models.ts`. Contexto estable
  (catálogo, documentos) va primero y marcado con `CACHE` para abaratar relecturas.
- **Trabajo largo** (llamadas a modelos, documentos grandes) va en funciones de Inngest,
  nunca en una Server Action. Los binarios se usan dentro del mismo `step.run`.

## Pendiente

- Extraer texto de Word/Excel y OCR para escaneados (hoy se leen PDF, imágenes y texto).
- Expedientes de más de 30 MB (lotes o Files API).
- Agentes formulador, validador y organizador; exportación a Word/PDF.
- Importar carpetas desde Google Drive.
- Reemplazar `data/requisitos/oxi_reconstruccion.json` (es un ejemplo) por la matriz real.
