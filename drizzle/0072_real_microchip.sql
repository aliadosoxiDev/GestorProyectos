CREATE TYPE "public"."motivo_version_modelo" AS ENUM('declarar_listo', 'radicar');--> statement-breakpoint
CREATE TABLE "modelos_mga" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"modelo" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"fuentes" jsonb NOT NULL,
	"actualizado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "modelos_mga" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "versiones_modelo_mga" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"motivo" "motivo_version_modelo" NOT NULL,
	"version" integer NOT NULL,
	"modelo" jsonb NOT NULL,
	"fuentes" jsonb NOT NULL,
	"nota" text,
	"creada_por" uuid,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "versiones_modelo_mga" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "modelos_mga" ADD CONSTRAINT "modelos_mga_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modelos_mga" ADD CONSTRAINT "modelos_mga_actualizado_por_users_id_fk" FOREIGN KEY ("actualizado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "versiones_modelo_mga" ADD CONSTRAINT "versiones_modelo_mga_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "versiones_modelo_mga" ADD CONSTRAINT "versiones_modelo_mga_creada_por_users_id_fk" FOREIGN KEY ("creada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "modelos_mga_proyecto_idx" ON "modelos_mga" USING btree ("proyecto_id");--> statement-breakpoint
CREATE INDEX "versiones_modelo_mga_proyecto_idx" ON "versiones_modelo_mga" USING btree ("proyecto_id","creada_en");