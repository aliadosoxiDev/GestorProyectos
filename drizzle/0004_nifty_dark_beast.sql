CREATE TYPE "public"."tipo_intervencion" AS ENUM('obra', 'dotacion', 'obra_dotacion');--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "tipo_intervencion" "tipo_intervencion";--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "bpin" text;