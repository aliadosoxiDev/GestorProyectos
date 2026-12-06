CREATE TYPE "public"."categoria_biblioteca" AS ENUM('normativa', 'listas', 'plantillas', 'certificados', 'diagnosticos', 'conceptos');--> statement-breakpoint
CREATE TABLE "documentos_biblioteca" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"titulo" text NOT NULL,
	"descripcion" text NOT NULL,
	"categoria" "categoria_biblioteca" NOT NULL,
	"version" text,
	"modalidades" "modalidad"[],
	"opciones" "opcion_vinculacion"[],
	"fases" "fase_proyecto"[],
	"archivo" text NOT NULL,
	"storage_path" text NOT NULL,
	"mime_type" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"estado" "estado_texto",
	"version_extraccion" integer,
	"paginas" integer DEFAULT 0 NOT NULL,
	"texto" text,
	"tokens" integer DEFAULT 0 NOT NULL,
	"sha256" text,
	"subido_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documentos_biblioteca_slug_unique" UNIQUE("slug"),
	CONSTRAINT "documentos_biblioteca_storage_path_unique" UNIQUE("storage_path")
);
--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD CONSTRAINT "documentos_biblioteca_subido_por_users_id_fk" FOREIGN KEY ("subido_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;