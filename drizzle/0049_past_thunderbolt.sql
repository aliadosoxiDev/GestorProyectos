CREATE TYPE "public"."estado_propuesta_criterios" AS ENUM('en_curso', 'pendiente', 'aprobada', 'descartada', 'reemplazada', 'fallida');--> statement-breakpoint
CREATE TABLE "criterios_linea" (
	"linea" "linea_inversion" PRIMARY KEY NOT NULL,
	"contenido" text NOT NULL,
	"fuentes" text[] DEFAULT '{}'::text[] NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"actualizado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "criterios_linea" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "propuestas_criterios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"linea" "linea_inversion" NOT NULL,
	"documento" text NOT NULL,
	"titulo_documento" text NOT NULL,
	"estado" "estado_propuesta_criterios" DEFAULT 'en_curso' NOT NULL,
	"contenido" text,
	"resumen" text,
	"fuentes" text[] DEFAULT '{}'::text[] NOT NULL,
	"revision_base" integer,
	"error" text,
	"solicitado_por" uuid,
	"revisado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "propuestas_criterios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "criterios_linea" ADD CONSTRAINT "criterios_linea_actualizado_por_users_id_fk" FOREIGN KEY ("actualizado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propuestas_criterios" ADD CONSTRAINT "propuestas_criterios_solicitado_por_users_id_fk" FOREIGN KEY ("solicitado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "propuestas_criterios" ADD CONSTRAINT "propuestas_criterios_revisado_por_users_id_fk" FOREIGN KEY ("revisado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "propuestas_criterios_linea_idx" ON "propuestas_criterios" USING btree ("linea","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "propuestas_criterios_una_en_curso_uq" ON "propuestas_criterios" USING btree ("linea") WHERE "propuestas_criterios"."estado" = 'en_curso';