CREATE TYPE "public"."estado_archivo_drive" AS ENUM('activo', 'eliminado_en_origen');--> statement-breakpoint
CREATE TYPE "public"."estado_carpeta_drive" AS ENUM('activa', 'sin_acceso', 'pausada');--> statement-breakpoint
CREATE TABLE "archivos_drive" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"documento_id" uuid,
	"archivo_id" text NOT NULL,
	"ruta" text NOT NULL,
	"version_drive" text NOT NULL,
	"md5" text,
	"estado" "estado_archivo_drive" DEFAULT 'activo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "archivos_drive_documento_id_unique" UNIQUE("documento_id")
);
--> statement-breakpoint
ALTER TABLE "archivos_drive" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "carpetas_drive" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"carpeta_id" text NOT NULL,
	"nombre" text NOT NULL,
	"estado" "estado_carpeta_drive" DEFAULT 'activa' NOT NULL,
	"ultima_sincronizacion" timestamp with time zone,
	"ultimo_error" text,
	"omitidos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"vinculada_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "carpetas_drive_proyecto_id_unique" UNIQUE("proyecto_id")
);
--> statement-breakpoint
ALTER TABLE "carpetas_drive" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "archivos_drive" ADD CONSTRAINT "archivos_drive_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archivos_drive" ADD CONSTRAINT "archivos_drive_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carpetas_drive" ADD CONSTRAINT "carpetas_drive_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carpetas_drive" ADD CONSTRAINT "carpetas_drive_vinculada_por_users_id_fk" FOREIGN KEY ("vinculada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "archivos_drive_proyecto_archivo_uq" ON "archivos_drive" USING btree ("proyecto_id","archivo_id");--> statement-breakpoint
CREATE INDEX "archivos_drive_proyecto_idx" ON "archivos_drive" USING btree ("proyecto_id");