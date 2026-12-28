CREATE TABLE "novedades_vistas" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"ultima" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "novedades_vistas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "novedades_vistas" ADD CONSTRAINT "novedades_vistas_usuario_id_users_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;