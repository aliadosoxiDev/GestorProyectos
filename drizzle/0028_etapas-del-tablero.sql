CREATE TYPE "public"."origen_proyecto" AS ENUM('propio', 'externo');--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "estado" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "estado" SET DEFAULT 'expediente'::text;--> statement-breakpoint
DROP TYPE "public"."estado_proyecto";--> statement-breakpoint
CREATE TYPE "public"."estado_proyecto" AS ENUM('ideacion', 'expediente', 'en_evaluacion', 'en_formulacion', 'en_revision', 'listo', 'radicado', 'aprobado', 'rechazado');--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "estado" SET DEFAULT 'expediente'::"public"."estado_proyecto";--> statement-breakpoint
ALTER TABLE "proyectos" ALTER COLUMN "estado" SET DATA TYPE "public"."estado_proyecto" USING "estado"::"public"."estado_proyecto";--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "origen" "origen_proyecto";--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "formulado_por" text;