-- Rellena el origen de las ideaciones que ya existían, con la misma regla que
-- antes se aplicaba comparando textos: si las indicaciones son un ajuste que
-- Hugo lanzó desde el hilo de la anterior, viene del hilo. Si son el comentario
-- con que se rechazó la anterior, viene de la revisión.
UPDATE "ideaciones" AS hija
SET "origen" = 'hilo'
FROM "ideaciones" AS base
WHERE hija."basada_en" = base."id"
  AND hija."indicaciones" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(base."conversacion") AS m
    WHERE m ->> 'ajuste' = btrim(hija."indicaciones")
  );--> statement-breakpoint
UPDATE "ideaciones" AS hija
SET "origen" = 'revision'
FROM "ideaciones" AS base
WHERE hija."basada_en" = base."id"
  AND hija."origen" = 'equipo'
  AND base."estado" = 'rechazada'
  AND hija."indicaciones" IS NOT NULL
  AND btrim(base."comentario_revision") = btrim(hija."indicaciones");
