CREATE TABLE "catalogo_indicadores_dnp" (
	"codigo" text PRIMARY KEY NOT NULL,
	"producto_codigo" text NOT NULL,
	"nombre" text NOT NULL,
	"unidad" text NOT NULL,
	"principal" boolean NOT NULL,
	"version" text NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalogo_indicadores_dnp" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "catalogo_productos_dnp" (
	"codigo" text PRIMARY KEY NOT NULL,
	"sector" text NOT NULL,
	"sector_nombre" text NOT NULL,
	"programa" text NOT NULL,
	"programa_nombre" text NOT NULL,
	"nombre" text NOT NULL,
	"descripcion" text NOT NULL,
	"medido_a" text NOT NULL,
	"nacional" boolean NOT NULL,
	"territorial" boolean NOT NULL,
	"tipologias" text[] NOT NULL,
	"version" text NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalogo_productos_dnp" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalogo_indicadores_dnp" ADD CONSTRAINT "catalogo_indicadores_dnp_producto_fk" FOREIGN KEY ("producto_codigo") REFERENCES "public"."catalogo_productos_dnp"("codigo") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalogo_indicadores_dnp_producto_idx" ON "catalogo_indicadores_dnp" USING btree ("producto_codigo");--> statement-breakpoint
CREATE INDEX "catalogo_productos_dnp_programa_idx" ON "catalogo_productos_dnp" USING btree ("programa");