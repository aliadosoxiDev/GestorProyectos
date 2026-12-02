CREATE TYPE "public"."estado_evaluacion" AS ENUM('pendiente', 'en_curso', 'esperando_revision', 'aprobada', 'rechazada', 'fallida');--> statement-breakpoint
CREATE TYPE "public"."estado_proyecto" AS ENUM('borrador', 'en_evaluacion', 'en_formulacion', 'en_revision', 'listo', 'radicado', 'aprobado', 'rechazado');--> statement-breakpoint
CREATE TYPE "public"."modalidad" AS ENUM('oxi_reconstruccion', 'oxi_tradicional');--> statement-breakpoint
CREATE TYPE "public"."veredicto" AS ENUM('cumple', 'parcial', 'no_cumple', 'no_aplica');--> statement-breakpoint
CREATE TABLE "documentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"storage_path" text NOT NULL,
	"mime_type" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"subido_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documentos_storage_path_unique" UNIQUE("storage_path")
);
--> statement-breakpoint
ALTER TABLE "documentos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "evaluaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"estado" "estado_evaluacion" DEFAULT 'pendiente' NOT NULL,
	"modelo" text,
	"resumen" text,
	"riesgos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"carta_solicitud" text,
	"error" text,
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
ALTER TABLE "evaluaciones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "proyectos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"entidad" text NOT NULL,
	"departamento" text,
	"municipio" text,
	"modalidad" "modalidad" DEFAULT 'oxi_reconstruccion' NOT NULL,
	"estado" "estado_proyecto" DEFAULT 'borrador' NOT NULL,
	"descripcion" text,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proyectos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "requisitos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"modalidad" "modalidad" NOT NULL,
	"codigo" text NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text NOT NULL,
	"categoria" text NOT NULL,
	"obligatorio" boolean DEFAULT true NOT NULL,
	"responsable" text,
	"orden" integer DEFAULT 0 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "requisitos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "resultados_requisito" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluacion_id" uuid NOT NULL,
	"requisito_id" uuid NOT NULL,
	"veredicto" "veredicto" NOT NULL,
	"justificacion" text NOT NULL,
	"documentos_soporte" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"accion_requerida" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resultados_requisito" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_subido_por_users_id_fk" FOREIGN KEY ("subido_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluaciones" ADD CONSTRAINT "evaluaciones_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluaciones" ADD CONSTRAINT "evaluaciones_iniciada_por_users_id_fk" FOREIGN KEY ("iniciada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluaciones" ADD CONSTRAINT "evaluaciones_revisada_por_users_id_fk" FOREIGN KEY ("revisada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resultados_requisito" ADD CONSTRAINT "resultados_requisito_evaluacion_id_evaluaciones_id_fk" FOREIGN KEY ("evaluacion_id") REFERENCES "public"."evaluaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resultados_requisito" ADD CONSTRAINT "resultados_requisito_requisito_id_requisitos_id_fk" FOREIGN KEY ("requisito_id") REFERENCES "public"."requisitos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documentos_proyecto_idx" ON "documentos" USING btree ("proyecto_id");--> statement-breakpoint
CREATE INDEX "evaluaciones_proyecto_idx" ON "evaluaciones" USING btree ("proyecto_id","created_at");--> statement-breakpoint
CREATE INDEX "proyectos_estado_idx" ON "proyectos" USING btree ("estado");--> statement-breakpoint
CREATE UNIQUE INDEX "requisitos_modalidad_codigo_uq" ON "requisitos" USING btree ("modalidad","codigo");--> statement-breakpoint
CREATE UNIQUE INDEX "resultados_evaluacion_requisito_uq" ON "resultados_requisito" USING btree ("evaluacion_id","requisito_id");