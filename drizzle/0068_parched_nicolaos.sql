CREATE TYPE "public"."estado_certificado" AS ENUM('pendiente', 'redactando', 'listo', 'fallido');--> statement-breakpoint
CREATE TABLE "certificados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"estado" "estado_certificado" DEFAULT 'pendiente' NOT NULL,
	"indicaciones" text,
	"documento_id" uuid,
	"anexo_documento_id" uuid,
	"contenido" jsonb,
	"pendientes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fuentes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"modelo" text,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"finalizado_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "certificados" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "certificados" ADD CONSTRAINT "certificados_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificados" ADD CONSTRAINT "certificados_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificados" ADD CONSTRAINT "certificados_anexo_documento_id_documentos_id_fk" FOREIGN KEY ("anexo_documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "certificados_proyecto_tipo_idx" ON "certificados" USING btree ("proyecto_id","tipo");