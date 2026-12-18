CREATE TABLE "sincronizaciones_biblioteca" (
	"fuente" text PRIMARY KEY NOT NULL,
	"url_pagina" text NOT NULL,
	"estado" text DEFAULT 'inactiva' NOT NULL,
	"ultima_verificacion_en" timestamp with time zone,
	"ultimo_cambio_en" timestamp with time zone,
	"total_documentos" integer DEFAULT 0 NOT NULL,
	"nuevos_ultimo_ciclo" integer DEFAULT 0 NOT NULL,
	"actualizados_ultimo_ciclo" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sincronizaciones_biblioteca" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "fuente_externa" text;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "origen_url" text;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "origen_entidad_id" text;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "origen_etag" text;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "origen_last_modified" text;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "sincronizado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "verificado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "retirado_de_fuente" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "documentos_biblioteca_fuente_externa_idx" ON "documentos_biblioteca" USING btree ("fuente_externa");