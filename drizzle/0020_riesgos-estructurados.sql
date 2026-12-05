-- Los riesgos pasan de texto libre a objetos con requisito, severidad y
-- corridas. Los anteriores quedan sin requisito, sin severidad y sin conteo:
-- no se inventa lo que el agente no dijo.
UPDATE "evaluaciones"
SET "riesgos" = (
  SELECT coalesce(
    jsonb_agg(
      CASE
        WHEN jsonb_typeof(r) = 'string'
          THEN jsonb_build_object('codigo', null, 'severidad', null, 'descripcion', r #>> '{}', 'corridas', null)
        ELSE r
      END
      ORDER BY i
    ),
    '[]'::jsonb
  )
  FROM jsonb_array_elements("riesgos") WITH ORDINALITY AS t(r, i)
)
WHERE jsonb_typeof("riesgos") = 'array' AND "riesgos" <> '[]'::jsonb;
