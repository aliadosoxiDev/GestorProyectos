ALTER TABLE "proyectos" ADD COLUMN "contribuyente" text;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "municipios" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "radicado_en" timestamp with time zone;