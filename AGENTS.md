<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Proyecto

Lee `README.md` (stack, estructura y convenciones). Reglas clave:
- Datos solo desde el servidor con Drizzle; llamar `requireUser()` antes de leer o escribir.
- Esquema en `src/db/schema.ts`; migraciones con `pnpm db:generate` / `pnpm db:migrate`.
- AI SDK 7: verificar APIs en `node_modules/ai/docs` (p. ej. `instructions`, `Output.object`).
- Trabajo con IA o largo → función de Inngest, no Server Action.
- Textos de UI y comentarios en español.
