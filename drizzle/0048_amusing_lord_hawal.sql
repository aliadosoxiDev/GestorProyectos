CREATE TABLE "memoria_proyecto" (
	"proyecto_id" uuid PRIMARY KEY NOT NULL,
	"instrucciones" text DEFAULT '' NOT NULL,
	"resumen" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "memoria_proyecto" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "memoria_proyecto" ADD CONSTRAINT "memoria_proyecto_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;