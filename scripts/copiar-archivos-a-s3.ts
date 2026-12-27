/**
 * Copia los archivos de Supabase Storage al bucket S3 (Cloudflare R2) de las
 * variables `S3_*`, con la misma ruta. No borra ni cambia nada en Supabase.
 *
 *   pnpm archivos:copiar             solo cuenta lo que falta
 *   pnpm archivos:copiar --copiar    copia
 *
 * Se puede repetir: salta los que ya están con el mismo tamaño. Con
 * `--reemplazar` copia también los que tienen otro tamaño en el destino, que
 * por defecto solo se avisan porque la app pudo haberlos cambiado allá.
 * Ver docs/operaciones/archivos-en-r2.md.
 */
import { env } from "../src/env";
import { almacenS3 } from "../src/lib/almacen/s3";
import { almacenSupabase } from "../src/lib/almacen/supabase";
import type { Almacen, ArchivoListado } from "../src/lib/almacen/tipos";
import { enParalelo } from "../src/lib/en-paralelo";
import { createAdminClient } from "../src/lib/supabase/admin";

const COPIAS_SIMULTANEAS = 4;

async function listarTodo(almacen: Almacen, carpeta = ""): Promise<ArchivoListado[]> {
  const { archivos, subcarpetas } = await almacen.listar(carpeta);
  for (const sub of subcarpetas) archivos.push(...(await listarTodo(almacen, sub)));
  return archivos;
}

const mb = (archivos: ArchivoListado[]) => `${(archivos.reduce((s, a) => s + a.bytes, 0) / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  if (!env.s3) throw new Error("Faltan las variables S3_* en el archivo de entorno.");
  const copiar = process.argv.includes("--copiar");
  const reemplazar = process.argv.includes("--reemplazar");
  const destino = almacenS3(env.s3);

  const origen = await listarTodo(almacenSupabase(env.SUPABASE_STORAGE_BUCKET));
  const enDestino = new Map((await listarTodo(destino)).map((a) => [a.ruta, a.bytes]));
  const nuevos = origen.filter((a) => !enDestino.has(a.ruta));
  const distintos = origen.filter((a) => enDestino.has(a.ruta) && enDestino.get(a.ruta) !== a.bytes);
  const pendientes = reemplazar ? [...nuevos, ...distintos] : nuevos;

  console.log(`En Supabase: ${origen.length} archivos (${mb(origen)}). Faltan en ${env.s3.bucket}: ${nuevos.length} (${mb(nuevos)}).`);
  if (distintos.length > 0) {
    console.log(`Con otro tamaño en el destino: ${distintos.length}${reemplazar ? " (se reemplazan)" : " (no se tocan)"}`);
    for (const a of distintos) console.log(`  ${a.ruta}`);
  }
  if (!copiar) return console.log("Simulación: no se copió nada. Agrega --copiar para hacerlo.");

  let listos = 0;
  const fallidos: string[] = [];
  await enParalelo(pendientes, COPIAS_SIMULTANEAS, async (a) => {
    try {
      const { data, error } = await createAdminClient().storage.from(env.SUPABASE_STORAGE_BUCKET).download(a.ruta);
      if (error) throw error;
      const contenido = new Uint8Array(await data.arrayBuffer());
      if (contenido.byteLength !== a.bytes) throw new Error(`llegaron ${contenido.byteLength} de ${a.bytes} bytes`);
      await destino.subir(a.ruta, contenido, data.type || "application/octet-stream");
      if (++listos % 25 === 0) console.log(`  ${listos} de ${pendientes.length}`);
    } catch (err) {
      fallidos.push(`${a.ruta}: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  console.log(`Copiados ${listos} de ${pendientes.length}.`);
  if (fallidos.length > 0) {
    console.error(`Fallaron ${fallidos.length}. Vuelve a correr el comando para reintentarlos:\n  ${fallidos.join("\n  ")}`);
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
