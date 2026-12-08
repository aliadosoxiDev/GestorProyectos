CREATE TYPE "public"."estado_formato" AS ENUM('pendiente', 'llenando', 'listo', 'fallido');--> statement-breakpoint
CREATE TABLE "formatos_llenados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"formato" text NOT NULL,
	"ideacion_id" uuid,
	"estado" "estado_formato" DEFAULT 'pendiente' NOT NULL,
	"documento_id" uuid,
	"pendientes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"llenados" integer DEFAULT 0 NOT NULL,
	"error" text,
	"modelo" text,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"finalizado_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "formatos_llenados" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "formatos_llenados" ADD CONSTRAINT "formatos_llenados_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formatos_llenados" ADD CONSTRAINT "formatos_llenados_ideacion_id_ideaciones_id_fk" FOREIGN KEY ("ideacion_id") REFERENCES "public"."ideaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formatos_llenados" ADD CONSTRAINT "formatos_llenados_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "formatos_llenados_proyecto_formato_idx" ON "formatos_llenados" USING btree ("proyecto_id","formato");