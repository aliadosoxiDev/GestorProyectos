ALTER TABLE "presupuestos" ADD COLUMN "observaciones" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "presupuestos" ADD COLUMN "documentos_omitidos" text[] DEFAULT '{}' NOT NULL;