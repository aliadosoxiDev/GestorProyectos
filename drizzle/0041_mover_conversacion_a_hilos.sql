-- Pasa la conversación de cada ideación (la columna jsonb `conversacion`) a
-- los hilos: un hilo principal de ideación por proyecto, donde quedan también
-- todas sus corridas, y un mensaje por fila en `mensajes_hilo`. Una respuesta
-- de Hugo apunta al mensaje del equipo que la precede. Un autor que ya no
-- existe queda en null.
INSERT INTO "hilos" ("proyecto_id", "fase", "titulo", "principal", "created_at", "updated_at")
SELECT "proyecto_id", 'ideacion', 'Hilo principal', true, min("created_at"), max("updated_at")
FROM "ideaciones"
GROUP BY "proyecto_id"
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "ideaciones" AS i
SET "hilo_id" = h."id"
FROM "hilos" AS h
WHERE h."proyecto_id" = i."proyecto_id" AND h."fase" = 'ideacion' AND h."principal";--> statement-breakpoint
INSERT INTO "mensajes_hilo" ("id", "hilo_id", "ideacion_id", "de", "responde_a", "texto", "autor", "datos", "created_at")
SELECT
  (m.valor ->> 'id')::uuid,
  i."hilo_id",
  i."id",
  m.valor ->> 'de',
  CASE
    WHEN m.valor ->> 'de' = 'hugo' AND i."conversacion" -> (m.n::int - 2) ->> 'de' = 'equipo' AND m.n > 1
    THEN (i."conversacion" -> (m.n::int - 2) ->> 'id')::uuid
  END,
  m.valor ->> 'texto',
  (SELECT u."id" FROM "auth"."users" AS u WHERE u."id"::text = m.valor ->> 'autor'),
  m.valor - 'id' - 'de' - 'texto' - 'en' - 'autor' - 'respondeA',
  (m.valor ->> 'en')::timestamptz
FROM "ideaciones" AS i
CROSS JOIN LATERAL jsonb_array_elements(i."conversacion") WITH ORDINALITY AS m(valor, n)
WHERE i."hilo_id" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "hilos" AS h
SET "updated_at" = greatest(h."updated_at", ultimo.en)
FROM (SELECT "hilo_id", max("created_at") AS en FROM "mensajes_hilo" GROUP BY "hilo_id") AS ultimo
WHERE ultimo."hilo_id" = h."id";
