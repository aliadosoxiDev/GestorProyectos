# Tests contra Postgres real

`pnpm test` simula la base. Lo que un mock no puede evaluar se prueba contra un Postgres de verdad
en archivos `*.db.test.ts`, que corren aparte con `pnpm test:db`: condiciones de carrera, `on
conflict`, índices únicos, transacciones, llaves foráneas y que las migraciones apliquen desde cero.

## Cómo correrlos

```bash
pnpm supabase:start   # si no está levantado
pnpm test:db
```

Se corren antes de cada push a `main`, aunque el cambio no toque `data/` ni el esquema. Tardan cerca de 35 segundos. El 2027-01-01 un
cambio en los Excel del chat dejó vieja una prueba de certificados que mira el tipo de cada casilla. No se corrieron porque «no tocaba la
base», y CI falló con la versión ya en producción: Vercel despliega sin esperar a CI.

Por defecto usan el Postgres del Supabase local (`127.0.0.1:56322`). `TEST_DATABASE_URL` apunta a
otro servidor, que tiene que ser local: el setup se niega a correr contra un host remoto, porque crea
y borra bases.

En CI corren en el job `db-tests` de `.github/workflows/ci.yml`, contra un `postgres:17` (la misma
versión mayor que el Supabase local).

## Qué hace cada corrida

1. `test/db/preparar-base.ts` crea una base nueva (`gestor_test_<pid>_<hora>`) en ese servidor. La
   base de desarrollo no se toca.
2. Crea `auth.users` con solo su `id`. En Supabase esa tabla la crea Auth, no nuestras migraciones,
   y las columnas de usuario (`creado_por`, `usuario_id`…) tienen llave foránea hacia ella.
3. Aplica las migraciones de `drizzle/` con el migrador de Drizzle, igual que en producción.
4. `test/db/antes-de-cada-archivo.ts` apunta `DATABASE_URL` a esa base, pone valores de relleno a
   las variables que exige `src/env.ts` y vacía todas las tablas de `public` y `auth` antes de cada
   test.
5. Al terminar, borra la base.

Los archivos corren uno a la vez (`fileParallelism: false`) porque comparten la base.

## Cómo escribir uno

- El archivo va junto al módulo que prueba: `src/features/<x>/data/<operacion>.db.test.ts`.
- Los datos mínimos salen de `test/db/fixtures.ts` (`@test/db/fixtures`). Un usuario se crea con
  `crearUsuario()`, que inserta en `auth.users`.
- Se escribe uno cuando el comportamiento depende de Postgres: una actualización condicional que
  compite con otra, un `onConflictDoNothing`, un borrado e inserción en transacción. Si un mock
  alcanza para probarlo, va en un `*.test.ts` normal.
- Para simular concurrencia basta con `Promise.all` de dos llamadas: el pool tiene varias conexiones
  y cada una corre en la suya.
