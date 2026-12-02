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
  app/                      Solo rutas: páginas, layouts y route handlers
  components/               UI genérica, sin dominio (badges, auto-refresco)
  db/
    index.ts                Cliente Drizzle
    schema/                 Un archivo por entidad + relaciones.ts; index.ts los reúne
  features/<nombre>/
    actions.ts              Server Actions ("use server"): validan sesión y entrada, orquestan
    data/                   Consultas Drizzle, un archivo por operación (crear-proyecto.ts…)
    server/                 Terceros y orquestación: IA, Storage, servicios externos
    components/ hooks/      UI de la feature (puede ir al navegador)
    schemas.ts  types.ts    Zod y tipos, seguros para el cliente
  inngest/                  Cliente, eventos tipados y funciones (solo orquestan)
  lib/
    ai/models.ts            Modelo por rol de agente (cambiar proveedor aquí)
    auth.ts                 requireUser(): sesión + lista de correos autorizados
    storage.ts              Bucket privado de documentos
    supabase/               Clientes server / browser / admin
    telemetry.ts            Langfuse + OpenTelemetry
  proxy.ts                  Refresco de sesión y redirección a /login
test/arquitectura.test.ts   Reglas de estructura que hace cumplir el build
data/requisitos/            Catálogo de requisitos por modalidad (JSON)
drizzle/                    Migraciones SQL generadas
scripts/                    seed.ts y con-entorno.ts (guardia de entornos de BD)
```

## Puesta en marcha

1. **Supabase**: crea el proyecto y activa el proveedor Google en *Authentication → Providers*.
   Agrega `http://localhost:3000/auth/callback` a las URLs de redirección.
2. **Variables**: `cp .env.example .env.local` y complétalas, incluida `DB_ENVIRONMENT=development`.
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

- **Por feature y por rol.** `data/` habla solo con nuestra base de datos (Drizzle);
  `server/` habla con terceros (IA, Storage, Inngest) y compone pasos. Un módulo que
  lee la BD y luego llama a un proveedor va en `server/`. Las features solo dependen
  de las declaradas en `DEPENDENCIAS` de `test/arquitectura.test.ts`.
- **Sesión en el punto de entrada.** Las páginas, route handlers y cada Server Action
  llaman a `requireUser()` antes de usar `data/`. Los módulos de `data/` no validan
  sesión para que Inngest pueda reutilizarlos. Las tablas tienen RLS activo sin
  políticas, así que la llave pública de Supabase no puede leerlas.
- **Fronteras cliente/servidor.** Todo `data/` y `server/` empieza con
  `import "server-only"`. ESLint impide que `components/`, `hooks/` y la raíz de cada
  feature importen código de servidor (los `import type` sí se permiten).
- **Imports profundos, sin barriles**: `@/features/proyectos/data/crear-proyecto`,
  nunca un `index.ts` que reexporte. La única excepción es `src/db/schema/index.ts`.
- **Cambios de esquema**: edita `src/db/schema/<entidad>.ts` → `pnpm db:generate` →
  revisa el SQL → `pnpm db:migrate`. No uses `supabase migration`. CI falla si el
  esquema cambia sin su migración.
- **Entornos de BD**: cada archivo `.env*` declara `DB_ENVIRONMENT`. `db:migrate`,
  `db:studio` y `db:seed` se niegan a tocar producción; sus variantes `:prod` leen
  `.env.produccion` y exigen `CONFIRMAR_PRODUCCION=si pnpm db:migrate:prod`.
- **IA**: los modelos se eligen por rol en `src/lib/ai/models.ts`. Contexto estable
  (catálogo, documentos) va primero y marcado con `CACHE` para abaratar relecturas.
- **Trabajo largo** (llamadas a modelos, documentos grandes) va en funciones de Inngest,
  nunca en una Server Action. Los binarios se usan dentro del mismo `step.run`.
- **Calidad**: `pnpm quality` (lint sin advertencias, typecheck y Vitest) debe pasar
  antes de subir cambios; CI lo corre junto con el build, gitleaks y la verificación
  de migraciones.

## Pendiente

- Extraer texto de Word/Excel y OCR para escaneados (hoy se leen PDF, imágenes y texto).
- Expedientes de más de 30 MB (lotes o Files API).
- Agentes formulador, validador y organizador; exportación a Word/PDF.
- Importar carpetas desde Google Drive.
- Reemplazar `data/requisitos/oxi_reconstruccion.json` (es un ejemplo) por la matriz real.
