-- Pasa el municipio único a la nueva lista y toma como fecha de radicación de
-- los proyectos que ya pasaron por ella la última actualización: es la mejor
-- aproximación que queda, y se puede corregir desde la app.
UPDATE "proyectos" SET "municipios" = ARRAY["municipio"] WHERE "municipio" IS NOT NULL;--> statement-breakpoint
UPDATE "proyectos" SET "radicado_en" = "updated_at" WHERE "estado" IN ('radicado', 'aprobado', 'rechazado') AND "radicado_en" IS NULL;
