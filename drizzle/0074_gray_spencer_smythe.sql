ALTER TYPE "public"."motivo_version_modelo" ADD VALUE 'aprobar_formulacion';--> statement-breakpoint
ALTER TABLE "formulaciones" ADD COLUMN "datos" jsonb;