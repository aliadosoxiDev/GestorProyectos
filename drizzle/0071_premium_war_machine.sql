ALTER TABLE "certificados" ADD COLUMN "version_generada_id" uuid;--> statement-breakpoint
ALTER TABLE "planes_certificados" ADD COLUMN "ficha_maestra" jsonb;--> statement-breakpoint
ALTER TABLE "planes_certificados" ADD COLUMN "revision" jsonb;