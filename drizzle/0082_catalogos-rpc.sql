ALTER TABLE "parametros_evaluacion" ALTER COLUMN "rpc_estandar" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "parametros_evaluacion" ADD COLUMN "catalogos" jsonb;--> statement-breakpoint
ALTER TABLE "parametros_evaluacion" ADD COLUMN "piloto" boolean DEFAULT false NOT NULL;