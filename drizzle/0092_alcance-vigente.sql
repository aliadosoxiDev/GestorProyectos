CREATE TYPE "public"."estado_cambio_alcance" AS ENUM('pendiente', 'confirmado', 'descartado');--> statement-breakpoint
CREATE TYPE "public"."origen_cambio_alcance" AS ENUM('hugo', 'claude');--> statement-breakpoint
CREATE TABLE "alcances" (
	"proyecto_id" uuid PRIMARY KEY NOT NULL,
	"activos" jsonb NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alcances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cambios_alcance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"estado" "estado_cambio_alcance" DEFAULT 'pendiente' NOT NULL,
	"origen" "origen_cambio_alcance" NOT NULL,
	"motivo" text NOT NULL,
	"fuente" text NOT NULL,
	"diferencia" jsonb NOT NULL,
	"avisos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revision_base" integer NOT NULL,
	"propuesto_por" uuid,
	"resuelto_por" uuid,
	"resuelto_por_nombre" text,
	"resuelto_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cambios_alcance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "alcances" ADD CONSTRAINT "alcances_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_alcance" ADD CONSTRAINT "cambios_alcance_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_alcance" ADD CONSTRAINT "cambios_alcance_propuesto_por_users_id_fk" FOREIGN KEY ("propuesto_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cambios_alcance" ADD CONSTRAINT "cambios_alcance_resuelto_por_users_id_fk" FOREIGN KEY ("resuelto_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cambios_alcance_proyecto_idx" ON "cambios_alcance" USING btree ("proyecto_id","created_at");