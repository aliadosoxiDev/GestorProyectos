/**
 * Carga inicial del catálogo de requisitos desde contenido/requisitos/*.json, carga
 * el catálogo de productos del DNP desde contenido/catalogo-dnp.json, los
 * parámetros de evaluación desde contenido/parametros-evaluacion.json y crea el
 * bucket privado de documentos si no existe. Cada archivo es la lista de una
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
import { and, ne, sql } from "drizzle-orm";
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
      exigibleDesde: z.enum(schema.etapaRequisito.enumValues),
      verificaCon: z.enum(schema.verificacionRequisito.enumValues),
      exceptuable: z.boolean().default(false),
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
  await cargarCatalogoDnp(db);
  await cargarParametrosEvaluacion(db);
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

const catalogoDnpSchema = z.object({
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  productos: z.array(
    z.object({
      codigo: z.string().regex(/^\d{7}$/),
      sector: z.string(),
      sectorNombre: z.string(),
      programa: z.string(),
      programaNombre: z.string(),
      nombre: z.string().min(1),
      descripcion: z.string(),
      medidoA: z.string(),
      nacional: z.boolean(),
      territorial: z.boolean(),
      tipologias: z.array(z.string()),
    }),
  ),
  indicadores: z.array(
    z.object({ codigo: z.string().regex(/^\d{9}$/), productoCodigo: z.string(), nombre: z.string().min(1), unidad: z.string(), principal: z.boolean() }),
  ),
});

/**
 * El catálogo del DNP no se edita en la app: cada carga pone al día los
 * códigos que trae y deja como no vigentes los que ya no vienen, sin
 * borrarlos (un modelo pudo haberlos usado).
 */
async function cargarCatalogoDnp(db: ReturnType<typeof drizzle<typeof schema>>) {
  const { version, productos, indicadores } = catalogoDnpSchema.parse(
    JSON.parse(await readFile(path.join(process.cwd(), "contenido/catalogo-dnp.json"), "utf8")),
  );
  const LOTE = 1000;
  const actualizar = (columnas: string[]) =>
    Object.fromEntries(columnas.map((c) => [c, sql.raw(`excluded.${c.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`)}`)]));

  await db.transaction(async (tx) => {
    for (let i = 0; i < productos.length; i += LOTE) {
      await tx
        .insert(schema.catalogoProductosDnp)
        .values(productos.slice(i, i + LOTE).map((p) => ({ ...p, version, vigente: true })))
        .onConflictDoUpdate({
          target: schema.catalogoProductosDnp.codigo,
          set: { ...actualizar(["sector", "sectorNombre", "programa", "programaNombre", "nombre", "descripcion", "medidoA", "nacional", "territorial", "tipologias", "version", "vigente"]), updatedAt: new Date() },
        });
    }
    for (let i = 0; i < indicadores.length; i += LOTE) {
      await tx
        .insert(schema.catalogoIndicadoresDnp)
        .values(indicadores.slice(i, i + LOTE).map((ind) => ({ ...ind, version, vigente: true })))
        .onConflictDoUpdate({
          target: schema.catalogoIndicadoresDnp.codigo,
          set: { ...actualizar(["productoCodigo", "nombre", "unidad", "principal", "version", "vigente"]), updatedAt: new Date() },
        });
    }
    await tx
      .update(schema.catalogoProductosDnp)
      .set({ vigente: false })
      .where(and(ne(schema.catalogoProductosDnp.version, version), sql`${schema.catalogoProductosDnp.vigente}`));
    await tx
      .update(schema.catalogoIndicadoresDnp)
      .set({ vigente: false })
      .where(and(ne(schema.catalogoIndicadoresDnp.version, version), sql`${schema.catalogoIndicadoresDnp.vigente}`));
  });
  console.log(`✓ Catálogo del DNP ${version}: ${productos.length} productos y ${indicadores.length} indicadores vigentes`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

const entradaRpc = z.object({ fila: z.number().int().positive(), nombre: z.string().min(1), rpc: z.number().nonnegative() });
const catalogosSchema = z.object({
  archivo: z.string(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  insumos: z.object({ hoja: z.string(), registros: z.array(entradaRpc).length(21) }),
  ingresosYBeneficios: z.object({ hoja: z.string(), registros: z.array(entradaRpc).length(363) }),
  depreciacion: z.object({ hoja: z.string(), registros: z.array(entradaRpc.extend({ vidaUtilAnios: z.number().int().positive() })).length(17) }),
});

const parametrosSchema = z.object({
  parametros: z.array(
    z.object({
      codigo: z.string().min(1),
      nombre: z.string().min(1),
      tasaDescuento: z.number().gt(-1).lt(1),
      rpcEstandar: z.number().positive().optional(),
      piloto: z.boolean().default(false),
      catalogos: z.literal("catalogos-rpc-mga.json").optional(),
      fuente: z.string().min(1),
      vigenteDesde: z.iso.date(),
      vigenteHasta: z.iso.date().nullable().default(null),
    }),
  ),
});

/**
 * Los parámetros del DNP para la evaluación económica. Solo inserta los
 * códigos nuevos: uno cargado no cambia, porque un modelo lo nombra y su foto
 * dice con cuáles se calculó. Para otros valores, un código nuevo.
 */
async function cargarParametrosEvaluacion(db: ReturnType<typeof drizzle<typeof schema>>) {
  const { parametros } = parametrosSchema.parse(JSON.parse(await readFile(path.join(process.cwd(), "contenido/parametros-evaluacion.json"), "utf8")));
  if (parametros.length === 0) {
    console.log("✓ Parámetros de evaluación: ninguno en el archivo");
    return;
  }
  const filas = await Promise.all(parametros.map(async ({ catalogos, ...p }) => {
    if (Boolean(catalogos) === Boolean(p.rpcEstandar)) throw new Error("Indique un catálogo RPC o un factor histórico.");
    const datos = catalogos ? catalogosSchema.parse(JSON.parse(await readFile(path.join(process.cwd(), "contenido", catalogos), "utf8"))) : null;
    return { ...p, catalogos: datos };
  }));
  const nuevos = await db.insert(schema.parametrosEvaluacion).values(filas).onConflictDoNothing().returning({ codigo: schema.parametrosEvaluacion.codigo });
  console.log(`✓ Parámetros de evaluación: ${nuevos.length} de ${parametros.length} nuevos`);
}
