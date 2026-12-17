CREATE TABLE "fragmentos_documento" (
	"version_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"desde" integer NOT NULL,
	"pagina" integer,
	"texto" text NOT NULL,
	"terminos" "tsvector" NOT NULL,
	"temas" smallint[] NOT NULL,
	"largo" integer NOT NULL,
	CONSTRAINT "fragmentos_documento_version_id_orden_pk" PRIMARY KEY("version_id","orden")
);
--> statement-breakpoint
ALTER TABLE "fragmentos_documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "textos_documento" ADD COLUMN "huella" text;--> statement-breakpoint
ALTER TABLE "textos_documento" ADD COLUMN "caracteres" integer;--> statement-breakpoint
ALTER TABLE "textos_documento" ADD COLUMN "indice" integer;--> statement-breakpoint
ALTER TABLE "fragmentos_documento" ADD CONSTRAINT "fragmentos_documento_version_id_textos_documento_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."textos_documento"("version_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fragmentos_documento_terminos_idx" ON "fragmentos_documento" USING gin ("terminos");--> statement-breakpoint
CREATE INDEX "fragmentos_documento_temas_idx" ON "fragmentos_documento" USING gin ("temas");