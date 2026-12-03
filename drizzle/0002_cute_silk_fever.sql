CREATE TYPE "public"."estado_texto" AS ENUM('texto', 'sin_texto', 'no_legible', 'danado');--> statement-breakpoint
CREATE TABLE "textos_documento" (
	"documento_id" uuid PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"estado" "estado_texto" NOT NULL,
	"paginas" integer DEFAULT 0 NOT NULL,
	"texto" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "textos_documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "textos_documento" ADD CONSTRAINT "textos_documento_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;