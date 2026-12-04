/**
 * Carga el catálogo de requisitos desde data/requisitos/*.json (upsert por
 * modalidad, opción, fase y código) y crea el bucket privado de documentos si
 * no existe. Cada archivo es la lista de una modalidad y una fase, y se carga
 * una vez por cada opción de vinculación que declara. Los códigos que ya no
 * están en el archivo se desactivan, no se borran: las evaluaciones
 * anteriores conservan sus resultados.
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
import { and, eq, notInArray, sql } from "drizzle-orm";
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
      responsable: z.string().optional(),
      obligatorio: z.boolean().default(true),
    }),
  ),
});

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
  const db = drizzle(client, { schema, casing: "snake_case" });

  const dir = path.join(process.cwd(), "data/requisitos");
  for (const archivo of (await readdir(dir)).filter((f) => f.endsWith(".json"))) {
    const { modalidad, opciones, fase, requisitos } = archivoSchema.parse(
      JSON.parse(await readFile(path.join(dir, archivo), "utf8")),
    );
    for (const opcion of opciones) {
      const filas = requisitos.map((r, i) => ({ ...r, modalidad, opcion, fase, orden: i + 1 }));

      await db
        .insert(schema.requisitos)
        .values(filas)
        .onConflictDoUpdate({
          target: [schema.requisitos.modalidad, schema.requisitos.opcion, schema.requisitos.fase, schema.requisitos.codigo],
          set: {
            nombre: sql`excluded.nombre`,
            descripcion: sql`excluded.descripcion`,
            categoria: sql`excluded.categoria`,
            responsable: sql`excluded.responsable`,
            obligatorio: sql`excluded.obligatorio`,
            orden: sql`excluded.orden`,
            activo: sql`true`,
          },
        });
      const retirados = await db
        .update(schema.requisitos)
        .set({ activo: false })
        .where(
          and(
            eq(schema.requisitos.modalidad, modalidad),
            eq(schema.requisitos.opcion, opcion),
            eq(schema.requisitos.fase, fase),
            eq(schema.requisitos.activo, true),
            notInArray(
              schema.requisitos.codigo,
              filas.map((f) => f.codigo),
            ),
          ),
        )
        .returning({ codigo: schema.requisitos.codigo });
      console.log(`✓ ${archivo}: ${filas.length} requisitos (${modalidad}, ${opcion}, ${fase})`);
      if (retirados.length) console.log(`  desactivados: ${retirados.map((r) => r.codigo).join(", ")}`);
    }
  }
  await client.end();

  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "documentos";
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: existente } = await supabase.storage.getBucket(bucket);
  if (!existente) {
    const { error } = await supabase.storage.createBucket(bucket, { public: false, fileSizeLimit: "50MB" });
    if (error) throw error;
    console.log(`✓ Bucket privado "${bucket}" creado`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
