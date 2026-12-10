/**
 * Regenera la biblioteca de referencia de Aliados Oxi a partir de la carpeta
 * con los originales (formatos, plantillas y normativa):
 *
 *   pnpm referencia:extraer "<carpeta con los originales>"
 *
 * Lee `contenido/referencia/fuentes.json`, extrae el texto de cada archivo con el
 * mismo extractor del expediente y escribe `contenido/referencia/textos/` e
 * `indice.json`. La salida no lleva fechas: si nada cambió en los originales,
 * el diff queda vacío. Falla si la carpeta trae un archivo que el manifiesto
 * no describe, o al revés, para que una versión nueva no entre sin revisar.
 *
 * Corre con `--conditions=react-server` porque el extractor importa
 * `server-only`.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { extraerTexto } from "../src/lib/documentos/extraer-texto";
import { estimarTokens } from "../src/lib/ai/partes-documento";
import { fuentesSchema, partirPorLineasDeInversion, type Fuente } from "./referencia";

const RAIZ = path.resolve(__dirname, "..");
const DIR = path.join(RAIZ, "contenido/referencia");
const TEXTOS = path.join(DIR, "textos");

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

type Entrada = {
  id: string;
  titulo: string;
  tipo: Fuente["tipo"];
  version: string | null;
  usos: Fuente["usos"];
  modalidades?: Fuente["modalidades"];
  opciones?: Fuente["opciones"];
  fases?: Fuente["fases"];
  descripcion: string;
  archivo: string;
  sha256: string;
  paginas: number;
  tokens: number;
  /** Relativa a `contenido/referencia`. Solo si el documento va entero. */
  ruta?: string;
  secciones?: Array<{ id: string; titulo: string; paginas: [number, number]; tokens: number; ruta: string }>;
};

async function escribir(ruta: string, texto: string) {
  await mkdir(path.dirname(path.join(DIR, ruta)), { recursive: true });
  await writeFile(path.join(DIR, ruta), `${texto.trim()}\n`);
}

async function procesar(fuente: Fuente, carpeta: string): Promise<Entrada> {
  const mimeType = MIME[path.extname(fuente.archivo).toLowerCase()];
  if (!mimeType) throw new Error(`${fuente.archivo}: formato no soportado`);
  const contenido = new Uint8Array(await readFile(path.join(carpeta, fuente.archivo)));
  const extraido = await extraerTexto({ nombre: fuente.archivo, mimeType, contenido });
  if (extraido.estado !== "texto" || !extraido.texto) {
    throw new Error(`${fuente.archivo}: no se obtuvo texto (estado ${extraido.estado})`);
  }

  const { archivo, id, titulo, tipo, version, usos, modalidades, opciones, fases, descripcion } = fuente;
  const entrada: Entrada = {
    id,
    titulo,
    tipo,
    version,
    usos,
    modalidades,
    opciones,
    fases,
    descripcion,
    archivo,
    sha256: createHash("sha256").update(contenido).digest("hex"),
    paginas: extraido.paginas,
    tokens: estimarTokens(extraido.texto),
  };

  if (fuente.partir === "lineas-inversion") {
    const secciones = partirPorLineasDeInversion(extraido.texto);
    entrada.secciones = [];
    for (const s of secciones) {
      const ruta = `textos/${id}/${s.id}.md`;
      await escribir(ruta, s.texto);
      entrada.secciones.push({ id: s.id, titulo: s.titulo, paginas: s.paginas, tokens: estimarTokens(s.texto), ruta });
    }
    return entrada;
  }

  entrada.ruta = `textos/${id}.md`;
  await escribir(entrada.ruta, extraido.texto);
  return entrada;
}

async function main() {
  const carpeta = process.argv[2];
  if (!carpeta) throw new Error('Uso: pnpm referencia:extraer "<carpeta con los originales>"');

  const { fuentes } = fuentesSchema.parse(JSON.parse(await readFile(path.join(DIR, "fuentes.json"), "utf8")));
  const enCarpeta = (await readdir(carpeta, { withFileTypes: true }))
    .filter((e) => e.isFile() && !e.name.startsWith("."))
    .map((e) => e.name.normalize("NFC"));
  const descritos = new Set(fuentes.map((f) => f.archivo.normalize("NFC")));

  const sinDescribir = enCarpeta.filter((a) => !descritos.has(a));
  const faltantes = fuentes.filter((f) => f.incluir && !enCarpeta.includes(f.archivo.normalize("NFC")));
  if (sinDescribir.length > 0 || faltantes.length > 0) {
    throw new Error(
      [
        sinDescribir.length > 0 && `Archivos sin describir en fuentes.json:\n  ${sinDescribir.join("\n  ")}`,
        faltantes.length > 0 && `Fuentes que no están en la carpeta:\n  ${faltantes.map((f) => f.archivo).join("\n  ")}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  // Los nombres en disco pueden venir en NFD (macOS): se lee con el nombre real.
  const nombreReal = new Map(
    (await readdir(carpeta)).map((n) => [n.normalize("NFC"), n] as const),
  );

  await rm(TEXTOS, { recursive: true, force: true });
  const documentos: Entrada[] = [];
  for (const fuente of fuentes.filter((f) => f.incluir)) {
    const archivo = nombreReal.get(fuente.archivo.normalize("NFC")) ?? fuente.archivo;
    const entrada = await procesar({ ...fuente, archivo }, carpeta);
    documentos.push({ ...entrada, archivo: fuente.archivo });
    const partes = entrada.secciones ? `, ${entrada.secciones.length} secciones` : "";
    console.log(`${fuente.id}: ${entrada.tokens.toLocaleString("es-CO")} tokens${partes}`);
  }

  const excluidos = fuentes.filter((f) => !f.incluir).map(({ archivo, id, motivo }) => ({ archivo, id, motivo }));
  const indice = {
    $comentario: "Generado por pnpm referencia:extraer a partir de fuentes.json. No se edita a mano.",
    documentos,
    excluidos,
  };
  await writeFile(path.join(DIR, "indice.json"), `${JSON.stringify(indice, null, 2)}\n`);

  const total = documentos.reduce((acc, d) => acc + d.tokens, 0);
  console.log(`\n${documentos.length} documentos, ${total.toLocaleString("es-CO")} tokens. ${excluidos.length} excluidos.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
