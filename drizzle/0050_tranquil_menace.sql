ALTER TYPE "public"."categoria_biblioteca" ADD VALUE 'aprobados';--> statement-breakpoint
ALTER TYPE "public"."categoria_biblioteca" ADD VALUE 'observaciones';--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "bpin" text;