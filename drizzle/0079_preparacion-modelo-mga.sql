-- Fase 6 del modelo MGA: necesidades, alternativas, riesgos, operación y beneficios.
-- Los modelos y las fotos que ya existen quedan con esas secciones vacías.
UPDATE "modelos_mga"
SET "modelo" = jsonb_set(
  "modelo",
  '{preparacion}',
  '{"necesidades": [], "alternativas": [], "riesgos": [], "operacion": null, "beneficios": []}'::jsonb || ("modelo"->'preparacion')
)
WHERE NOT ("modelo"->'preparacion' ? 'riesgos');
--> statement-breakpoint
UPDATE "versiones_modelo_mga"
SET "modelo" = jsonb_set(
  "modelo",
  '{preparacion}',
  '{"necesidades": [], "alternativas": [], "riesgos": [], "operacion": null, "beneficios": []}'::jsonb || ("modelo"->'preparacion')
)
WHERE NOT ("modelo"->'preparacion' ? 'riesgos');
