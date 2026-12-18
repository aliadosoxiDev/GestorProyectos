CREATE TABLE "planes_certificados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"estado" "estado_certificado" DEFAULT 'pendiente' NOT NULL,
	"indicaciones" text,
	"anexo" jsonb,
	"anexo_documento_id" uuid,
	"resumen" text,
	"avisos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"modelo" text,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"finalizado_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planes_certificados" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "certificados_proyecto_tipo_idx";--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "ambito" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "motivo" text;--> statement-breakpoint
ALTER TABLE "certificados" ADD COLUMN "descartado" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "planes_certificados" ADD CONSTRAINT "planes_certificados_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planes_certificados" ADD CONSTRAINT "planes_certificados_anexo_documento_id_documentos_id_fk" FOREIGN KEY ("anexo_documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "planes_certificados_proyecto_idx" ON "planes_certificados" USING btree ("proyecto_id");--> statement-breakpoint
CREATE UNIQUE INDEX "certificados_proyecto_tipo_ambito_idx" ON "certificados" USING btree ("proyecto_id","tipo","ambito");