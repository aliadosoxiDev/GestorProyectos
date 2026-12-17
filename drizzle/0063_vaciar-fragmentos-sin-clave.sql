-- Los fragmentos de VERSION_INDICE 1 no tienen la clave de contenido que agrega
-- la migración siguiente. Se borran y el relleno (pnpm expediente:indexar) los
-- vuelve a armar con VERSION_INDICE 2. Mientras tanto la búsqueda sigue en memoria.
DELETE FROM "fragmentos_documento";--> statement-breakpoint
UPDATE "textos_documento" SET "indice" = NULL WHERE "indice" IS NOT NULL;
