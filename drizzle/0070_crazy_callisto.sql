ALTER TABLE "certificados" DROP CONSTRAINT "certificados_anexo_documento_id_documentos_id_fk";
--> statement-breakpoint
ALTER TABLE "certificados" DROP COLUMN "anexo_documento_id";