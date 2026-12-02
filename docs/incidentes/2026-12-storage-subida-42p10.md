# Subida de documentos falla con `database error, code: 42P10` en Supabase local

**Fecha:** 2026-12-02
**Entorno:** solo local (Supabase CLI 2.117.0, `postgres:17.12.0.002`, `storage-api:v1.98.8`)
**Impacto:** no se podía subir ningún archivo al expediente de un proyecto.

## Síntoma

Al subir un archivo desde la página del proyecto, bajo el cuadro de subida aparece:

```
<archivo>.pdf: database error, code: 42P10
```

El documento no se registra y el expediente sigue en `(0)`.

## Diagnóstico

1. `prepararSubida` funciona: los logs de Storage muestran el `POST /object/upload/sign/...` con
   respuesta 200.
2. El `PUT /object/upload/sign/...` que hace el navegador (`uploadToSignedUrl` en
   `src/features/proyectos/components/subir-documentos.tsx`) responde 500. Se ve en el log:

   ```bash
   docker logs --since 30m supabase_storage_gestor-proyectos-local 2>&1 | grep 42P10
   ```

3. El error de Postgres es `there is no unique or exclusion constraint matching the ON CONFLICT
   specification` (`queryName: UpsertObject`). Storage ejecuta:

   ```sql
   INSERT INTO storage.objects (...) VALUES (...)
   ON CONFLICT (bucket_id, name COLLATE "C") WHERE archived_at IS NULL DO UPDATE ...
   ```

4. En la base, el índice que debería resolver ese `ON CONFLICT` no lleva la intercalación `C`:

   ```sql
   select indexdef from pg_indexes where indexname = 'idx_objects_current_version';
   -- CREATE UNIQUE INDEX idx_objects_current_version ON storage.objects
   --   USING btree (bucket_id, name) WHERE (archived_at IS NULL)
   ```

   Postgres solo acepta como árbitro un índice con la misma intercalación, así que no encuentra
   ninguno.

## Causa

Hay un desajuste entre las imágenes de Supabase. El índice ya existía con la definición vieja,
sin `COLLATE "C"`, y la migración `0066-objects-current-version-index.sql` de `storage-api` lo
crea con `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS`. Como el nombre ya existía, la
migración no hizo nada y el índice quedó con la definición que no coincide con la consulta.

No lo causa el código ni las migraciones del proyecto: `drizzle.config.ts` filtra por
`schemaFilter: ["public"]` y nada en el repo toca `storage`.

## Solución

Recrear el índice con la intercalación correcta. El dueño es `supabase_admin`. Con `postgres` el
`DROP INDEX` falla con `must be owner of index`.

```bash
docker exec supabase_db_gestor-proyectos-local psql -U supabase_admin -d postgres \
  -v ON_ERROR_STOP=1 \
  -c 'BEGIN;' \
  -c 'DROP INDEX storage.idx_objects_current_version;' \
  -c 'CREATE UNIQUE INDEX idx_objects_current_version ON storage.objects (bucket_id, name COLLATE "C") WHERE archived_at IS NULL;' \
  -c 'COMMIT;'
```

Para verificarlo, sube un archivo de prueba con la llave secreta y bórralo después. La subida
devuelve `Key`, `Id` y `version` en lugar del error.

## Pendiente

- La corrección vive solo en la base local. Vuelve a ser necesaria tras `pnpm supabase:reset` o
  si se recrean los contenedores. Se puede automatizar en el paso `setup` de
  `scripts/supabase-local.ts`.
- En Supabase Cloud no se ha visto. Ese esquema lo administra Supabase.
