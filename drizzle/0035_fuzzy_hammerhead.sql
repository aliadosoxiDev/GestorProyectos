CREATE TYPE "public"."rol_acceso" AS ENUM('miembro', 'admin');--> statement-breakpoint
CREATE TABLE "accesos" (
	"correo" text PRIMARY KEY NOT NULL,
	"rol" "rol_acceso" DEFAULT 'miembro' NOT NULL,
	"nota" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accesos_correo_normalizado" CHECK ("accesos"."correo" = lower(btrim("accesos"."correo")) and "accesos"."correo" like '%_@_%')
);
--> statement-breakpoint
ALTER TABLE "accesos" ENABLE ROW LEVEL SECURITY;