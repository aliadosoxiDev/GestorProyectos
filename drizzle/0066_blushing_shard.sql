CREATE TYPE "public"."uso_referencia" AS ENUM('evaluador', 'formulador', 'chat', 'ideador');--> statement-breakpoint
CREATE TABLE "secciones_biblioteca" (
	"documento_id" uuid NOT NULL,
	"seccion" text NOT NULL,
	"orden" integer NOT NULL,
	"titulo" text NOT NULL,
	"pagina_desde" integer NOT NULL,
	"pagina_hasta" integer NOT NULL,
	"tokens" integer NOT NULL,
	"texto" text NOT NULL,
	CONSTRAINT "secciones_biblioteca_documento_id_seccion_pk" PRIMARY KEY("documento_id","seccion")
);
--> statement-breakpoint
ALTER TABLE "secciones_biblioteca" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documentos_biblioteca" ADD COLUMN "usos" "uso_referencia"[];--> statement-breakpoint
ALTER TABLE "secciones_biblioteca" ADD CONSTRAINT "secciones_biblioteca_documento_id_documentos_biblioteca_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos_biblioteca"("id") ON DELETE cascade ON UPDATE no action;