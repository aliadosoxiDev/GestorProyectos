import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { consultasRecuperacion, type ConsultaEsperada } from "@test/fixtures/consultas-recuperacion";
import { fragmentar, recuperar, type TextoConsultable } from "@/lib/ai/recuperacion";
import { buscarEnBiblioteca } from "./buscar-en-biblioteca";

/**
 * Mide la búsqueda en la biblioteca de referencia real, sin red.
 * `pnpm eval:recuperacion` imprime el detalle por pregunta. Los mínimos
 * evitan retrocesos: si una mejora los supera, se suben.
 *
 * La herramienta prueba primero la búsqueda literal y solo usa BM25 si esa no
 * encuentra nada. Se mide ese camino, que es lo que recibe el modelo, y aparte
 * BM25 solo para saber cuánto aportaría si ordenara siempre.
 */
const MINIMOS = {
  herramienta: { aciertosEn8: 0.5, mrr: 0.31 },
  bm25: { aciertosEn8: 0.72, mrr: 0.42 },
};

const RAIZ = path.resolve(import.meta.dirname, "../../../../contenido/referencia/textos");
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

  it("la herramienta ubica los pasajes esperados entre los primeros resultados", async () => {
    const resumen = await medir("Herramienta (literal y BM25)", (consulta) => buscarEnBiblioteca(piezas, consulta, { vectorizar: null }));
    expect(resumen.aciertosEn8).toBeGreaterThanOrEqual(MINIMOS.herramienta.aciertosEn8);
    expect(resumen.mrr).toBeGreaterThanOrEqual(MINIMOS.herramienta.mrr);
  });

  it("BM25 solo ubica los pasajes esperados entre los primeros resultados", async () => {
    const resumen = await medir("BM25 solo", (consulta) => recuperar(textos, consulta, 8, null));
    expect(resumen.aciertosEn8).toBeGreaterThanOrEqual(MINIMOS.bm25.aciertosEn8);
    expect(resumen.mrr).toBeGreaterThanOrEqual(MINIMOS.bm25.mrr);
  });
});
