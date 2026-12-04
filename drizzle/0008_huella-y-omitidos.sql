ALTER TABLE "textos_documento" ADD COLUMN "sha256" text;--> statement-breakpoint
ALTER TABLE "evaluaciones" ADD COLUMN "documentos_omitidos" jsonb DEFAULT '[]'::jsonb NOT NULL;