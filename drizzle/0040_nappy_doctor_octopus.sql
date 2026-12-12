CREATE TYPE "public"."fase_hilo" AS ENUM('ideacion', 'estructuracion', 'formulacion');--> statement-breakpoint
CREATE TABLE "hilos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"fase" "fase_hilo" NOT NULL,
	"titulo" text NOT NULL,
	"principal" boolean DEFAULT false NOT NULL,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hilos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mensajes_hilo" (
	"id" uuid PRIMARY KEY NOT NULL,
	"hilo_id" uuid NOT NULL,
	"ideacion_id" uuid NOT NULL,
	"de" text NOT NULL,
	"responde_a" uuid,
	"texto" text NOT NULL,
	"autor" uuid,
	"datos" jsonb DEFAULT '{"ajuste":null}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mensajes_hilo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ideaciones" ADD COLUMN "hilo_id" uuid;--> statement-breakpoint
ALTER TABLE "hilos" ADD CONSTRAINT "hilos_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hilos" ADD CONSTRAINT "hilos_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes_hilo" ADD CONSTRAINT "mensajes_hilo_hilo_id_hilos_id_fk" FOREIGN KEY ("hilo_id") REFERENCES "public"."hilos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes_hilo" ADD CONSTRAINT "mensajes_hilo_ideacion_id_ideaciones_id_fk" FOREIGN KEY ("ideacion_id") REFERENCES "public"."ideaciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes_hilo" ADD CONSTRAINT "mensajes_hilo_autor_users_id_fk" FOREIGN KEY ("autor") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hilos_proyecto_fase_idx" ON "hilos" USING btree ("proyecto_id","fase","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "hilos_principal_idx" ON "hilos" USING btree ("proyecto_id","fase") WHERE "hilos"."principal";--> statement-breakpoint
CREATE INDEX "mensajes_hilo_hilo_idx" ON "mensajes_hilo" USING btree ("hilo_id","created_at");--> statement-breakpoint
CREATE INDEX "mensajes_hilo_ideacion_idx" ON "mensajes_hilo" USING btree ("ideacion_id","created_at");--> statement-breakpoint
ALTER TABLE "ideaciones" ADD CONSTRAINT "ideaciones_hilo_id_hilos_id_fk" FOREIGN KEY ("hilo_id") REFERENCES "public"."hilos"("id") ON DELETE set null ON UPDATE no action;