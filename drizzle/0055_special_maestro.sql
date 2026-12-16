CREATE TYPE "public"."origen_documento" AS ENUM('manual', 'drive');--> statement-breakpoint
CREATE TABLE "versiones_documento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documento_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"storage_path" text NOT NULL,
	"mime_type" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"sha256" text,
	"creada_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "versiones_documento_storage_path_unique" UNIQUE("storage_path")
);
--> statement-breakpoint
ALTER TABLE "versiones_documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "evaluacion_versiones" (
	"evaluacion_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"leida" boolean NOT NULL,
	CONSTRAINT "evaluacion_versiones_evaluacion_id_version_id_pk" PRIMARY KEY("evaluacion_id","version_id")
);
--> statement-breakpoint
ALTER TABLE "evaluacion_versiones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "version_actual_id" uuid;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "origen" "origen_documento" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "documentos" ADD COLUMN "eliminado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "textos_documento" ADD COLUMN "version_id" uuid;--> statement-breakpoint
ALTER TABLE "versiones_documento" ADD CONSTRAINT "versiones_documento_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "versiones_documento" ADD CONSTRAINT "versiones_documento_creada_por_users_id_fk" FOREIGN KEY ("creada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluacion_versiones" ADD CONSTRAINT "evaluacion_versiones_evaluacion_id_evaluaciones_id_fk" FOREIGN KEY ("evaluacion_id") REFERENCES "public"."evaluaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluacion_versiones" ADD CONSTRAINT "evaluacion_versiones_version_id_versiones_documento_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."versiones_documento"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "versiones_documento_numero_uq" ON "versiones_documento" USING btree ("documento_id","numero");--> statement-breakpoint
CREATE INDEX "evaluacion_versiones_version_idx" ON "evaluacion_versiones" USING btree ("version_id");--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_version_actual_id_versiones_documento_id_fk" FOREIGN KEY ("version_actual_id") REFERENCES "public"."versiones_documento"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "textos_documento" ADD CONSTRAINT "textos_documento_version_id_versiones_documento_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."versiones_documento"("id") ON DELETE cascade ON UPDATE no action;