ALTER TABLE "evaluaciones" ADD COLUMN "corridas" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "resultados_requisito" ADD COLUMN "votos" jsonb;--> statement-breakpoint
ALTER TABLE "resultados_requisito" ADD COLUMN "discrepancias" jsonb DEFAULT '[]'::jsonb NOT NULL;