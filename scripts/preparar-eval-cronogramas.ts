/**
 * Pone en una COPIA de la base local un proyecto inventado con los libros de
 * una carpeta, para medir a Hugo con `pnpm eval:chat`. Sin opciones, los
 * cronogramas de `test/archivos/cronogramas` y `test/fixtures/chat-cronogramas.json`:
 *
 *   DATABASE_URL=postgresql://.../eval_cronogramas tsx scripts/preparar-eval-cronogramas.ts [--casos casos.json --carpeta libros/] [--limpiar]
 *
 * El almacén de archivos sí es el local de siempre. `--limpiar` borra de ahí la
 * carpeta de este proyecto, con lo que generó Hugo. Solo corre sobre una base
 * local cuyo nombre empieza por `eval_` (los pasos: `docs/operaciones/eval-chat.md`).
 */
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const { values } = parseArgs({
  options: {
    casos: { type: "string", default: "test/fixtures/chat-cronogramas.json" },
    carpeta: { type: "string", default: "test/archivos/cronogramas" },
    limpiar: { type: "boolean", default: false },
  },
});
const casos = JSON.parse(readFileSync(values.casos, "utf8")) as { proyectoId: string };
const CARPETA = values.carpeta;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const id = casos.proyectoId;
const local = (url: string | undefined) => ["127.0.0.1", "localhost"].includes(new URL(url ?? "http://falta").hostname);

const { DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_STORAGE_BUCKET } = process.env;
if (!local(DATABASE_URL) || !new URL(DATABASE_URL!).pathname.startsWith("/eval_") || !local(NEXT_PUBLIC_SUPABASE_URL)) {
  console.error("Uso: DATABASE_URL=<base local eval_...> tsx scripts/preparar-eval-cronogramas.ts [--limpiar], con el almacén local.");
  process.exit(2);
}
const archivos = createClient(NEXT_PUBLIC_SUPABASE_URL!, SUPABASE_SECRET_KEY!).storage.from(SUPABASE_STORAGE_BUCKET!);

async function limpiar() {
  for (const carpeta of [`${id}/generados`, id]) {
    const { data, error } = await archivos.list(carpeta, { limit: 1000 });
    if (error) throw error;
    // Las carpetas salen en la lista sin id.
    const rutas = data.filter((a) => a.id).map((a) => `${carpeta}/${a.name}`);
    if (!rutas.length) continue;
    const borrado = await archivos.remove(rutas);
    if (borrado.error) throw borrado.error;
    console.log(`${carpeta}: ${rutas.length} archivos borrados`);
  }
}

async function preparar() {
  const sql = postgres(DATABASE_URL!, { max: 1 });
  try {
    await sql`delete from proyectos where id = ${id}`;
    const [creado] = await sql`
      insert into proyectos (id, nombre, entidad, departamento, modalidad, estado, municipios, origen)
      select ${id}, 'Reforzamiento del Centro Agroindustrial del Tolima y dotación de sedes educativas', 'Gobernación del Tolima', 'Tolima', modalidad, 'ideacion', ${["Chaparral"]}, origen
      from proyectos limit 1 returning id`;
    if (!creado) throw new Error("La copia no tiene ningún proyecto del que tomar la modalidad.");
    for (const nombre of readdirSync(CARPETA).filter((f) => f.endsWith(".xlsx"))) {
      const bytes = readFileSync(`${CARPETA}/${nombre}`);
      const ruta = `${id}/${randomUUID()}-${nombre.replace(/[^\w.-]+/g, "_")}`;
      const { error } = await archivos.upload(ruta, bytes, { contentType: XLSX });
      if (error) throw error;
      const [doc] = await sql`insert into documentos (proyecto_id, nombre) values (${id}, ${nombre}) returning id`;
      const [version] = await sql`
        insert into versiones_documento (documento_id, numero, storage_path, mime_type, tamano_bytes, sha256)
        values (${doc.id}, 1, ${ruta}, ${XLSX}, ${bytes.length}, ${createHash("sha256").update(bytes).digest("hex")}) returning id`;
      await sql`update documentos set version_actual_id = ${version.id} where id = ${doc.id}`;
      console.log(nombre);
    }
  } finally {
    await sql.end();
  }
}

(values.limpiar ? limpiar() : preparar()).catch((e) => {
  console.error(e);
  process.exit(1);
});
