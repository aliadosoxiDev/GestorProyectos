/**
 * Sube a Storage los archivos originales de la biblioteca de referencia, para
 * que la pantalla de requisitos ofrezca descargarlos:
 *
 *   pnpm referencia:subir "<carpeta con los originales>"
 *   pnpm referencia:subir:prod "<carpeta con los originales>"
 *
 * Toma la lista de `contenido/referencia/indice.json`, no de la carpeta: sube la
 * versión de la que salió cada texto. Falla si un archivo falta o no tiene la
 * huella del índice (corre antes `pnpm referencia:extraer`). Lo que ya está en
 * Storage no se vuelve a subir: la ruta lleva la huella. Lo que pasa del
 * límite del bucket se omite con un aviso: la app responde que el original no
 * está disponible.
 *
 * Se ejecuta a través de `scripts/con-entorno.ts`, que valida DB_ENVIRONMENT.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import indice from "../contenido/referencia/indice.json";
import { rutaOriginal } from "../src/features/referencia/originales";

config({ path: process.env.ARCHIVO_ENTORNO ?? ".env.local", quiet: true });

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

async function main() {
  const carpeta = process.argv[2];
  if (!carpeta) {
    console.error('Uso: pnpm referencia:subir "<carpeta con los originales>"');
    process.exit(2);
  }

  const bucket = process.env.SUPABASE_STORAGE_BUCKET ?? "documentos";
  const storage = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!).storage.from(bucket);

  let subidos = 0;
  const omitidos: string[] = [];
  for (const doc of indice.documentos) {
    const contenido = await readFile(path.join(carpeta, doc.archivo));
    const huella = createHash("sha256").update(contenido).digest("hex");
    if (huella !== doc.sha256) {
      throw new Error(`${doc.archivo}: no es la versión del índice. Corre pnpm referencia:extraer con esta carpeta.`);
    }

    const ruta = rutaOriginal(doc);
    const { error } = await storage.upload(ruta, contenido, {
      contentType: MIME[path.extname(doc.archivo).toLowerCase()],
      upsert: false,
    });
    if (error && /maximum allowed size/i.test(error.message)) {
      omitidos.push(`${doc.archivo} (${Math.round(contenido.length / 1024 / 1024)} MB)`);
      continue;
    }
    if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(`${doc.archivo}: ${error.message}`);
    if (!error) subidos++;
  }
  const yaEstaban = indice.documentos.length - subidos - omitidos.length;
  console.log(`✓ ${subidos} originales subidos, ${yaEstaban} ya estaban (bucket "${bucket}")`);
  for (const o of omitidos) console.warn(`! Omitido por pasar del límite del bucket: ${o}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
