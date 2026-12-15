CREATE TABLE "carpetas_biblioteca" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"categoria" "categoria_biblioteca" NOT NULL,
	"nombre" text NOT NULL,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "carpetas_biblioteca" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "carpetas_biblioteca" ADD CONSTRAINT "carpetas_biblioteca_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "carpetas_biblioteca_categoria_nombre_idx" ON "carpetas_biblioteca" USING btree ("categoria","nombre");