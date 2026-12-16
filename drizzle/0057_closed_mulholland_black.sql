ALTER TABLE "documentos" DROP CONSTRAINT "documentos_storage_path_unique";--> statement-breakpoint
ALTER TABLE "textos_documento" DROP CONSTRAINT "textos_documento_documento_id_documentos_id_fk";
--> statement-breakpoint
ALTER TABLE "textos_documento" ADD PRIMARY KEY ("version_id");--> statement-breakpoint
ALTER TABLE "textos_documento" ALTER COLUMN "version_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "documentos" DROP COLUMN "storage_path";--> statement-breakpoint
ALTER TABLE "documentos" DROP COLUMN "mime_type";--> statement-breakpoint
ALTER TABLE "documentos" DROP COLUMN "tamano_bytes";--> statement-breakpoint
ALTER TABLE "textos_documento" DROP COLUMN "documento_id";--> statement-breakpoint
ALTER TABLE "textos_documento" DROP COLUMN "sha256";