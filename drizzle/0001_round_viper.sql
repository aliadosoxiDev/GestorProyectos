CREATE TYPE "public"."rol_mensaje" AS ENUM('user', 'assistant');--> statement-breakpoint
CREATE TABLE "conversaciones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"usuario_id" uuid,
	"titulo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversaciones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mensajes_chat" (
	"id" text PRIMARY KEY NOT NULL,
	"conversacion_id" uuid NOT NULL,
	"rol" "rol_mensaje" NOT NULL,
	"partes" jsonb NOT NULL,
	"modelo" text,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_salida" integer DEFAULT 0 NOT NULL,
	"tokens_cache_lectura" integer DEFAULT 0 NOT NULL,
	"tokens_cache_escritura" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mensajes_chat" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "conversaciones" ADD CONSTRAINT "conversaciones_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversaciones" ADD CONSTRAINT "conversaciones_usuario_id_users_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes_chat" ADD CONSTRAINT "mensajes_chat_conversacion_id_conversaciones_id_fk" FOREIGN KEY ("conversacion_id") REFERENCES "public"."conversaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversaciones_proyecto_usuario_idx" ON "conversaciones" USING btree ("proyecto_id","usuario_id","updated_at");--> statement-breakpoint
CREATE INDEX "mensajes_chat_conversacion_idx" ON "mensajes_chat" USING btree ("conversacion_id","created_at");