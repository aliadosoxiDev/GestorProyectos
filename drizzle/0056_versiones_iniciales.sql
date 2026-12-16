-- Cada documento existente pasa a tener su versión 1 con el archivo que ya tenía.
-- El SHA-256 que guardó la extracción del texto pasa a la versión.
INSERT INTO "versiones_documento" ("documento_id", "numero", "storage_path", "mime_type", "tamano_bytes", "sha256", "creada_por", "created_at", "updated_at")
SELECT d."id", 1, d."storage_path", d."mime_type", d."tamano_bytes", t."sha256", d."subido_por", d."created_at", d."created_at"
FROM "documentos" d
LEFT JOIN "textos_documento" t ON t."documento_id" = d."id";
--> statement-breakpoint
UPDATE "documentos" d
SET "version_actual_id" = v."id"
FROM "versiones_documento" v
WHERE v."documento_id" = d."id" AND v."numero" = 1;
--> statement-breakpoint
-- El texto extraído pasa a colgar de la versión.
UPDATE "textos_documento" t
SET "version_id" = v."id"
FROM "versiones_documento" v
WHERE v."documento_id" = t."documento_id";
--> statement-breakpoint
-- La clave pasa a `version_id` en la migración siguiente, que no quita la anterior.
ALTER TABLE "textos_documento" DROP CONSTRAINT "textos_documento_pkey";
