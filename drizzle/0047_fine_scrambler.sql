ALTER TABLE "formulaciones" ADD COLUMN "ediciones_documento" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "formulaciones" ADD COLUMN "pdf_de_edicion" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "formulaciones" ADD COLUMN "error_pdf" text;