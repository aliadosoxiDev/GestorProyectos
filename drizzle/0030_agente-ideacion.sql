CREATE TYPE "public"."estado_ideacion" AS ENUM('pendiente', 'investigando', 'ideando', 'validando', 'esperando_revision', 'aprobada', 'rechazada', 'fallida');--> statement-breakpoint
CREATE TABLE "ideaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"estado" "estado_ideacion" DEFAULT 'pendiente' NOT NULL,
	"basada_en" uuid,
	"indicaciones" text,
	"modelo" text,
	"investigacion" text,
	"perfil" jsonb,
	"validacion" jsonb,
	"rondas" integer DEFAULT 0 NOT NULL,
	"error" text,
	"documentos_omitidos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"tokens_cache_lectura" integer DEFAULT 0 NOT NULL,
	"tokens_cache_escritura" integer DEFAULT 0 NOT NULL,
	"busquedas_web" integer DEFAULT 0 NOT NULL,
	"iniciada_por" uuid,
	"revisada_por" uuid,
	"revisada_en" timestamp with time zone,
	"comentario_revision" text,
	"finalizada_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ideaciones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD CONSTRAINT "ideaciones_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD CONSTRAINT "ideaciones_basada_en_ideaciones_id_fk" FOREIGN KEY ("basada_en") REFERENCES "public"."ideaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD CONSTRAINT "ideaciones_iniciada_por_users_id_fk" FOREIGN KEY ("iniciada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD CONSTRAINT "ideaciones_revisada_por_users_id_fk" FOREIGN KEY ("revisada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ideaciones_proyecto_idx" ON "ideaciones" USING btree ("proyecto_id","created_at");