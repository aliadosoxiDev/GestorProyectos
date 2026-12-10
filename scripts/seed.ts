/**
 * Carga inicial del catálogo de requisitos desde contenido/requisitos/*.json y crea
 * el bucket privado de documentos si no existe. Cada archivo es la lista de una
 * modalidad y una fase, y se carga una vez por cada opción de vinculación que
 * declara.
 *
 * Solo inserta los códigos que la base no tiene: el catálogo se edita en la
 * app (`/requisitos`), así que el seed no pisa esos cambios ni desactiva lo que
 * falte en el archivo. Ver docs/planes/2026-12-gestion-de-datos-desde-la-app.md.
 *
 *   pnpm db:seed          (desarrollo, .env.local)
 *   pnpm db:seed:prod     (producción, .env.produccion)
 *
 * Se ejecuta a través de `scripts/con-entorno.ts`, que valida DB_ENVIRONMENT.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "../src/db/schema";

config({ path: process.env.ARCHIVO_ENTORNO ?? ".env.local", quiet: true });

const archivoSchema = z.object({
  modalidad: z.enum(schema.modalidad.enumValues),
  /** Opciones de vinculación a las que aplica la misma lista. */
  opciones: z.array(z.enum(schema.opcionVinculacion.enumValues)).min(1),
  fase: z.enum(schema.faseProyecto.enumValues),
  requisitos: z.array(
    z.object({
      codigo: z.string().min(1),
      nombre: z.string().min(1),
      descripcion: z.string().min(1),
      categoria: z.string().min(1),
      documento: z.enum(schema.documentoRequisito.enumValues),
      responsable: z.string().optional(),
      obligatorio: z.boolean().default(true),
      comprobaciones: z
        .array(
          z.object({
            id: z.string().min(1),
            pregunta: z.string().min(1),
            fuente: z.string().min(1),
            condicion: z.string().min(1).nullable(),
            tipologias: z.array(z.string().min(1)),
          }),
        )
        .default([]),
    }),
  ),
});

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
  const db = drizzle(client, { schema, casing: "snake_case" });

  const dir = path.join(process.cwd(), "contenido/requisitos");
  for (const archivo of (await readdir(dir)).filter((f) => f.endsWith(".json"))) {
    const { modalidad, opciones, fase, requisitos } = archivoSchema.parse(
      JSON.parse(await readFile(path.join(dir, archivo), "utf8")),
    );
    for (const opcion of opciones) {
      const filas = requisitos.map((r, i) => ({ ...r, modalidad, opcion, fase, orden: i + 1 }));

      const nuevos = await db
        .insert(schema.requisitos)
        .values(filas)
        .onConflictDoNothing()
        .returning({ codigo: schema.requisitos.codigo });
      console.log(`✓ ${archivo}: ${nuevos.length} de ${filas.length} requisitos nuevos (${modalidad}, ${opcion}, ${fase})`);
    }
  }
  await client.end();

  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "documentos";
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: existente } = await supabase.storage.getBucket(bucket);
  if (!existente) {
    // 100 MB por el instructivo de la PIIP (58 MB). El plan Free de Supabase no
    // admite un límite mayor que el global (50 MB): ahí el bucket queda sin
    // límite propio y rige el del proyecto.
    let { error } = await supabase.storage.createBucket(bucket, { public: false, fileSizeLimit: "100MB" });
    let limite = "100 MB";
    if (error && /maximum allowed size/i.test(error.message)) {
      ({ error } = await supabase.storage.createBucket(bucket, { public: false }));
      limite = "el límite global del proyecto";
    }
    if (error) throw error;
    console.log(`✓ Bucket privado "${bucket}" creado (archivos hasta ${limite})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
