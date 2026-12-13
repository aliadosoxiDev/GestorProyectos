CREATE TYPE "public"."estado_presupuesto" AS ENUM('pendiente', 'armando', 'listo', 'fallido');--> statement-breakpoint
CREATE TABLE "presupuestos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"estado" "estado_presupuesto" DEFAULT 'pendiente' NOT NULL,
	"presupuesto" jsonb,
	"cronograma" jsonb,
	"version" integer DEFAULT 0 NOT NULL,
	"editado_por" uuid,
	"error" text,
	"modelo" text,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"finalizado_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "presupuestos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "presupuestos" ADD CONSTRAINT "presupuestos_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presupuestos" ADD CONSTRAINT "presupuestos_editado_por_users_id_fk" FOREIGN KEY ("editado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "presupuestos_proyecto_idx" ON "presupuestos" USING btree ("proyecto_id");