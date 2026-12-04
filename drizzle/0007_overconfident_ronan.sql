CREATE TYPE "public"."fase_proyecto" AS ENUM('prefactibilidad', 'factibilidad');--> statement-breakpoint
CREATE TYPE "public"."opcion_vinculacion" AS ENUM('fiducia', 'convenio');--> statement-breakpoint
DROP INDEX "requisitos_modalidad_codigo_uq";--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "opcion" "opcion_vinculacion" DEFAULT 'fiducia' NOT NULL;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "fase" "fase_proyecto" DEFAULT 'factibilidad' NOT NULL;--> statement-breakpoint
ALTER TABLE "requisitos" ADD COLUMN "opcion" "opcion_vinculacion" DEFAULT 'fiducia' NOT NULL;--> statement-breakpoint
ALTER TABLE "requisitos" ADD COLUMN "fase" "fase_proyecto" DEFAULT 'factibilidad' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "requisitos_catalogo_codigo_uq" ON "requisitos" USING btree ("modalidad","opcion","fase","codigo");