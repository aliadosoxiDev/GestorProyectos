CREATE TYPE "public"."emisor_observacion" AS ENUM('art', 'ministerio', 'otra');--> statement-breakpoint
CREATE TYPE "public"."etapa_requisito" AS ENUM('ideacion', 'estructuracion', 'formulacion', 'radicacion');--> statement-breakpoint
CREATE TYPE "public"."verificacion_requisito" AS ENUM('expediente', 'modelo', 'tercero');--> statement-breakpoint
ALTER TYPE "public"."motivo_version_modelo" ADD VALUE 'responder_observaciones';--> statement-breakpoint
CREATE TABLE "excepciones_radicacion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"requisito_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"motivo" text NOT NULL,
	"registrada_por" uuid,
	"registrada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"retirada_por" uuid,
	"retirada_en" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "excepciones_radicacion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "observaciones_radicacion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"emisor" "emisor_observacion" NOT NULL,
	"entidad" text,
	"texto" text NOT NULL,
	"recibida_el" date NOT NULL,
	"plazo" date,
	"respuesta" text,
	"respondida_por" uuid,
	"respondida_en" timestamp with time zone,
	"version_modelo_id" uuid,
	"registrada_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "observaciones_radicacion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "requisitos" ADD COLUMN "exigible_desde" "etapa_requisito" DEFAULT 'estructuracion' NOT NULL;--> statement-breakpoint
ALTER TABLE "requisitos" ADD COLUMN "verifica_con" "verificacion_requisito" DEFAULT 'expediente' NOT NULL;--> statement-breakpoint
ALTER TABLE "requisitos" ADD COLUMN "exceptuable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "excepciones_radicacion" ADD CONSTRAINT "excepciones_radicacion_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "excepciones_radicacion" ADD CONSTRAINT "excepciones_radicacion_requisito_id_requisitos_id_fk" FOREIGN KEY ("requisito_id") REFERENCES "public"."requisitos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "excepciones_radicacion" ADD CONSTRAINT "excepciones_radicacion_registrada_por_users_id_fk" FOREIGN KEY ("registrada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "excepciones_radicacion" ADD CONSTRAINT "excepciones_radicacion_retirada_por_users_id_fk" FOREIGN KEY ("retirada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observaciones_radicacion" ADD CONSTRAINT "observaciones_radicacion_proyecto_id_proyectos_id_fk" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observaciones_radicacion" ADD CONSTRAINT "observaciones_radicacion_respondida_por_users_id_fk" FOREIGN KEY ("respondida_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observaciones_radicacion" ADD CONSTRAINT "observaciones_radicacion_version_modelo_id_versiones_modelo_mga_id_fk" FOREIGN KEY ("version_modelo_id") REFERENCES "public"."versiones_modelo_mga"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observaciones_radicacion" ADD CONSTRAINT "observaciones_radicacion_registrada_por_users_id_fk" FOREIGN KEY ("registrada_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "excepciones_radicacion_proyecto_idx" ON "excepciones_radicacion" USING btree ("proyecto_id");--> statement-breakpoint
CREATE INDEX "observaciones_radicacion_proyecto_idx" ON "observaciones_radicacion" USING btree ("proyecto_id");