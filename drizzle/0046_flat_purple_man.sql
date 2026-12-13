CREATE TABLE "mensajes_fase" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hilo_id" uuid NOT NULL,
	"de" text NOT NULL,
	"responde_a" uuid,
	"texto" text NOT NULL,
	"autor" uuid,
	"datos" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mensajes_fase" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mensajes_fase" ADD CONSTRAINT "mensajes_fase_hilo_id_hilos_id_fk" FOREIGN KEY ("hilo_id") REFERENCES "public"."hilos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes_fase" ADD CONSTRAINT "mensajes_fase_autor_users_id_fk" FOREIGN KEY ("autor") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mensajes_fase_hilo_idx" ON "mensajes_fase" USING btree ("hilo_id","created_at");