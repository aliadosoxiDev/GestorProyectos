CREATE TYPE "public"."estado_formulacion" AS ENUM('pendiente', 'redactando', 'validando', 'compilando', 'esperando_revision', 'aprobada', 'rechazada', 'fallida');--> statement-breakpoint
CREATE TABLE "formulaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"estado" "estado_formulacion" DEFAULT 'pendiente' NOT NULL,
	"basada_en" uuid,
	"indicaciones" text,
	"modelo" text,
	"documento" jsonb,
	"validacion" jsonb,
	"rondas" integer DEFAULT 0 NOT NULL,
	"pdf_path" text,
	"error" text,
	"documentos_omitidos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"tokens_cache_lectura" integer DEFAULT 0 NOT NULL,
	"tokens_cache_escritura" integer DEFAULT 0 NOT NULL,
	"iniciada_por" uuid,
	"revisada_por" uuid,
	"revisada_en" timestamp with time zone,
	"comentario_revision" text,
	"finalizada_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "formulaciones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "formulaciones" ADD CONSTRAINT "formulaciones_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formulaciones" ADD CONSTRAINT "formulaciones_basada_en_formulaciones_id_fk" FOREIGN KEY ("basada_en") REFERENCES "public"."formulaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formulaciones" ADD CONSTRAINT "formulaciones_iniciada_por_users_id_fk" FOREIGN KEY ("iniciada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formulaciones" ADD CONSTRAINT "formulaciones_revisada_por_users_id_fk" FOREIGN KEY ("revisada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "formulaciones_proyecto_idx" ON "formulaciones" USING btree ("proyecto_id","created_at");