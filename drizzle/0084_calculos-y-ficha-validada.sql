ALTER TABLE "ideaciones" ADD COLUMN "perfil_validado" jsonb;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD COLUMN "calculos" jsonb DEFAULT '[]'::jsonb NOT NULL;