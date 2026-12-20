-- Fase 7 del modelo MGA: evaluación económica y programación.
-- Los modelos y las fotos que ya existen quedan sin evaluación fijada y sin programación.
UPDATE "modelos_mga"
SET "modelo" = "modelo"
  || '{"evaluacion": {"metodo": null, "anioInicio": null, "horizonteAnios": null, "parametros": null}}'::jsonb
  || '{"programacion": {"metasPorVigencia": [], "fuentes": [], "focalizacion": []}}'::jsonb
WHERE NOT ("modelo" ? 'programacion');
--> statement-breakpoint
UPDATE "versiones_modelo_mga"
SET "modelo" = "modelo"
  || '{"evaluacion": {"metodo": null, "anioInicio": null, "horizonteAnios": null, "parametros": null}}'::jsonb
  || '{"programacion": {"metasPorVigencia": [], "fuentes": [], "focalizacion": []}}'::jsonb
WHERE NOT ("modelo" ? 'programacion');
