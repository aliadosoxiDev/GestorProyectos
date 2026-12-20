CREATE TABLE "avances_ideacion" (
	"ideacion_id" uuid NOT NULL,
	"clave" text NOT NULL,
	"posiciones" jsonb,
	CONSTRAINT "avances_ideacion_ideacion_id_clave_pk" PRIMARY KEY("ideacion_id","clave")
);
--> statement-breakpoint
ALTER TABLE "avances_ideacion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "avances_ideacion" ADD CONSTRAINT "avances_ideacion_ideacion_id_ideaciones_id_fk" FOREIGN KEY ("ideacion_id") REFERENCES "public"."ideaciones"("id") ON DELETE cascade ON UPDATE no action;