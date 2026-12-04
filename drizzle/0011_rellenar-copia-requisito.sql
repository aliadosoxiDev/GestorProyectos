-- Copia en cada resultado el código, el nombre y la obligatoriedad que tiene hoy su requisito.
UPDATE "resultados_requisito" AS r
SET "codigo" = q."codigo", "nombre" = q."nombre", "obligatorio" = q."obligatorio"
FROM "requisitos" AS q
WHERE q."id" = r."requisito_id";
