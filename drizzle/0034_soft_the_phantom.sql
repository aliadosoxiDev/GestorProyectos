ALTER TYPE "public"."estado_ideacion" ADD VALUE 'esperando_respuestas' BEFORE 'ideando';--> statement-breakpoint
ALTER TABLE "ideaciones" ADD COLUMN "preguntas" jsonb;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD COLUMN "respuestas" jsonb DEFAULT '[]'::jsonb NOT NULL;