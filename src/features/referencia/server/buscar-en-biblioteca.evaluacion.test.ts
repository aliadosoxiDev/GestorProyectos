import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { consultasRecuperacion, type ConsultaEsperada } from "@test/fixtures/consultas-recuperacion";
import { fragmentar, recuperar, type TextoConsultable } from "@/lib/ai/recuperacion";
import { buscarEnBiblioteca } from "./buscar-en-biblioteca";

/**
 * Mide la búsqueda en la biblioteca de referencia real (el corpus de
 * `test/fixtures/biblioteca`, como estaba en diciembre de 2026), sin red.
 * `pnpm eval:recuperacion` imprime el detalle por pregunta. Los mínimos
 * evitan retrocesos: si una mejora los supera, se suben.
 *
 * Se mide `buscarEnBiblioteca`, el mismo camino de la herramienta, sin embeddings.
 * Con `EMBEDDINGS_URL` y `EMBEDDINGS_MODELO` se mide también el reordenamiento
 * híbrido. Los vectores quedan en `node_modules/.cache/embeddings-eval`, así que
 * repetir la medición con el mismo modelo no vuelve a llamar al servicio.
 */
const MINIMOS = { aciertosEn8: 0.72, mrr: 0.42 };
/** Recorren todo el corpus: en CI pasan de los 5 s por omisión de Vitest. */
const LIMITE_MS = 60_000;

const RAIZ = path.resolve(import.meta.dirname, "../../../../test/fixtures/biblioteca/textos");
const textos: TextoConsultable[] = readdirSync(RAIZ, { recursive: true, encoding: "utf8" })
  .filter((archivo) => archivo.endsWith(".md"))
  .map((archivo) => ({
    documento: archivo.replace(/\.md$/, "").split(path.sep).join("/"),
    titulo: archivo,
    version: null,
    texto: readFileSync(path.join(RAIZ, archivo), "utf8"),
  }));
const piezas = textos.map((t) => ({ pieza: { id: t.documento, titulo: t.titulo, version: t.version }, texto: t.texto }));

const plano = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
const acierta = (c: ConsultaEsperada, r: { documento: string; fragmento: string }) =>
  c.esperados.some((e) => (!e.documento || r.documento.startsWith(e.documento)) && plano(r.fragmento).includes(plano(e.contiene)));

/** Vectores en disco por modelo y texto. Solo pide al servicio los que faltan. */
function vectorizarConCache(url: string, modelo: string, llave?: string) {
  const carpeta = path.resolve(import.meta.dirname, "../../../../node_modules/.cache/embeddings-eval");
  const archivo = path.join(carpeta, modelo.replace(/[^\w.-]+/g, "_") + ".json");
  let cache: Record<string, number[]> = {};
  try {
    cache = JSON.parse(readFileSync(archivo, "utf8"));
  } catch {}
  const clave = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 24);
  return async (entradas: string[]) => {
    const faltantes = [...new Set(entradas.filter((t) => !cache[clave(t)]))];
    for (let i = 0; i < faltantes.length; i += 32) {
      const lote = faltantes.slice(i, i + 32);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(llave && { Authorization: "Bearer " + llave }) },
        body: JSON.stringify({ model: modelo, input: lote }),
      });
      if (!res.ok) throw new Error(`El servicio de embeddings respondió HTTP ${res.status}`);
      const { data } = (await res.json()) as { data: { index: number; embedding: number[] }[] };
      for (const d of data) cache[clave(lote[d.index])] = d.embedding;
    }
    if (faltantes.length) {
      mkdirSync(carpeta, { recursive: true });
      writeFileSync(archivo, JSON.stringify(cache));
    }
    return entradas.map((t) => cache[clave(t)]);
  };
}

type Buscador = (consulta: string) => Promise<{ motor: string; resultados: { documento: string; fragmento: string }[] }>;

async function medir(nombre: string, buscar: Buscador) {
  const filas: { consulta: string; motor: string; posicion: number | null; primero: string | null }[] = [];
  for (const c of consultasRecuperacion) {
    const { motor, resultados } = await buscar(c.consulta);
    const posicion = resultados.slice(0, 8).findIndex((r) => acierta(c, r)) + 1;
    filas.push({ consulta: c.consulta, motor, posicion: posicion || null, primero: resultados[0]?.documento ?? null });
  }
  const total = filas.length;
  const en = (k: number) => filas.filter((f) => f.posicion && f.posicion <= k).length / total;
  const mrr = filas.reduce((s, f) => s + (f.posicion ? 1 / f.posicion : 0), 0) / total;
  const resumen = { preguntas: total, aciertosEn1: en(1), aciertosEn3: en(3), aciertosEn8: en(8), mrr };
  if (process.env.EVAL_DETALLE) console.table(filas);
  console.info(nombre, JSON.stringify(resumen, (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)));
  return resumen;
}

describe("evaluación de la búsqueda en la biblioteca", () => {
  it("cada pasaje esperado existe dentro de un fragmento del corpus", () => {
    const fragmentos = textos.flatMap((t) => [...fragmentar(t)]);
    const faltantes = consultasRecuperacion.filter((c) => !fragmentos.some((f) => acierta(c, f)));
    expect(faltantes.map((c) => c.consulta)).toEqual([]);
  });

  it("ubica los pasajes esperados entre los primeros resultados", async () => {
    const resumen = await medir("Recuperación", (consulta) => buscarEnBiblioteca(piezas, consulta, { vectorizar: null }));
    expect(resumen.aciertosEn8).toBeGreaterThanOrEqual(MINIMOS.aciertosEn8);
    expect(resumen.mrr).toBeGreaterThanOrEqual(MINIMOS.mrr);
  }, LIMITE_MS);

  it("informa cuántos pasajes entran entre los candidatos que se reordenan", async () => {
    // El reordenamiento con embeddings solo ve los 24 mejores de BM25: es su techo.
    let dentro = 0;
    for (const c of consultasRecuperacion) {
      const { resultados } = await recuperar(textos, c.consulta, 24, null);
      if (resultados.some((r) => acierta(c, r))) dentro++;
    }
    console.info("Techo del reordenamiento", JSON.stringify({ candidatos: 24, aciertos: Math.round((dentro / consultasRecuperacion.length) * 1000) / 1000 }));
  }, LIMITE_MS);

  const { EMBEDDINGS_URL: url, EMBEDDINGS_MODELO: modelo, EMBEDDINGS_API_KEY: llave } = process.env;
  it.runIf(url && modelo)("mide el reordenamiento híbrido con el servicio de embeddings", async () => {
    const vectorizar = vectorizarConCache(url!, modelo!, llave);
    await medir(`Híbrida (${modelo})`, (consulta) => buscarEnBiblioteca(piezas, consulta, { vectorizar }));
  }, 600_000);
});
