<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Proyecto

Lee `README.md` (stack, estructura y convenciones). Reglas clave:
- Código por feature: `features/<x>/data/` (solo Drizzle, un archivo por operación), `server/` (IA, Storage, terceros), `actions.ts` (Server Actions), `components/`, `schemas.ts`/`types.ts`. `app/` solo tiene rutas.
- `requireUser()` en cada página, route handler y Server Action antes de usar `data/`; `data/` no valida sesión.
- `import "server-only"` al inicio de todo `data/` y `server/`. Imports profundos, sin archivos barril.
- `test/arquitectura.test.ts` hace cumplir estas reglas; una feature nueva se declara en `DEPENDENCIAS`.
- Esquema en `src/db/schema/<entidad>.ts`; migraciones con `pnpm db:generate` / `pnpm db:migrate`. Nunca editar `drizzle/` a mano.
- AI SDK 7: verificar APIs en `node_modules/ai/docs` (p. ej. `instructions`, `Output.object`).
- Trabajo con IA o largo → función de Inngest, no Server Action.
- Textos de UI y comentarios en español.
- Rutas sin sesión: solo en `src/lib/rutas-publicas.ts`.
- SQL escrito a mano: `pnpm db:generate:custom`; `test/migraciones.test.ts` vigila el journal.
- Documentación en `docs/` según la taxonomía y reglas de `docs/README.md`; todo documento nuevo se enlaza en su índice. `pnpm docs:check` lo hace cumplir.
- Texto visible sin raya (—), semirraya (–), punto y coma ni interpunto (·): punto o coma, y `gap-x-*` para separar datos. Lo hace cumplir `test/textos-visibles.test.ts`.
- Un cambio que el equipo nota al usar la app se cuenta en `src/features/novedades/novedades.ts`, en lenguaje de usuario (ver `docs/producto/novedades.md`).
- Commits: `tipo(ámbito): descripción` en español (ver Convenciones en `README.md`).
- Cuando Hugo se equivoca, no basta con corregir ese caso: se cambia lo que lo rodea para que no se repita.
  1. Anota el error en `test/errores-plantados.test.ts`, aunque nada lo detecte todavía.
  2. Usa el arreglo más firme que sirva: que lo calcule el código, que el código lo detecte y no entregue, que se entregue con un aviso visible, y solo al final una instrucción en el prompt.
  3. Prueba el control con archivos o trazas reales: qué atrapa, qué falsas alarmas da y qué no pudo revisar, que nunca pasa en silencio.
  4. Mídelo también con archivos y pedidos de otra forma, que no hayas usado al programar. El ejemplo de una instrucción nunca es la respuesta del caso medido: Hugo la copia y la prueba pasa sola.
  - No lleva control lo que es de criterio (tono, extensión) ni lo que pasó una vez sin daño: se anota. Si cambia una cifra o una fecha, o le llega a un tercero, basta una vez.
- Antes de terminar un cambio: `pnpm quality`. Si toca `data/` o el esquema, y siempre antes de un push a `main`, también `pnpm test:db` (Postgres real, `*.db.test.ts`). Vercel despliega sin esperar a CI.
