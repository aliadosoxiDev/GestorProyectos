CREATE TABLE "adjuntos_chat" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"hilo_id" uuid,
	"mensaje_id" uuid,
	"nombre" text NOT NULL,
	"storage_path" text NOT NULL,
	"mime_type" text NOT NULL,
	"tamano_bytes" bigint NOT NULL,
	"sha256" text,
	"estado" "estado_texto",
	"paginas" integer DEFAULT 0 NOT NULL,
	"texto" text,
	"documento_id" uuid,
	"subido_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adjuntos_chat_storage_path_unique" UNIQUE("storage_path")
);
--> statement-breakpoint
ALTER TABLE "adjuntos_chat" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "adjuntos_chat" ADD CONSTRAINT "adjuntos_chat_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjuntos_chat" ADD CONSTRAINT "adjuntos_chat_hilo_id_hilos_id_fk" FOREIGN KEY ("hilo_id") REFERENCES "public"."hilos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjuntos_chat" ADD CONSTRAINT "adjuntos_chat_documento_id_documentos_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documentos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjuntos_chat" ADD CONSTRAINT "adjuntos_chat_subido_por_users_id_fk" FOREIGN KEY ("subido_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "adjuntos_chat_hilo_idx" ON "adjuntos_chat" USING btree ("hilo_id","created_at");--> statement-breakpoint
CREATE INDEX "adjuntos_chat_proyecto_idx" ON "adjuntos_chat" USING btree ("proyecto_id");