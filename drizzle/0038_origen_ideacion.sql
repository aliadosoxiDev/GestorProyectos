CREATE TYPE "public"."origen_ideacion" AS ENUM('equipo', 'revision', 'hilo');--> statement-breakpoint
ALTER TABLE "ideaciones" ADD COLUMN "origen" "origen_ideacion" DEFAULT 'equipo' NOT NULL;