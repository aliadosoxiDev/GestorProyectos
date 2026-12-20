CREATE TABLE "parametros_evaluacion" (
	"codigo" text PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"tasa_descuento" double precision NOT NULL,
	"rpc_estandar" double precision NOT NULL,
	"fuente" text NOT NULL,
	"vigente_desde" date NOT NULL,
	"vigente_hasta" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "parametros_evaluacion" ENABLE ROW LEVEL SECURITY;