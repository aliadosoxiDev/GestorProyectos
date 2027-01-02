import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { consultasDeHugo, consultasDePersona, consultasRecuperacion, type ConsultaEsperada } from "@test/fixtures/consultas-recuperacion";
import { fragmentar, type TextoConsultable } from "@/lib/ai/recuperacion";
import { buscarEnBiblioteca } from "./buscar-en-biblioteca";

/**
 * Mide la búsqueda en la biblioteca de referencia real (el corpus de
 * `test/fixtures/biblioteca`, como estaba en diciembre de 2026), sin red.
 * `pnpm eval:recuperacion` imprime el detalle por pregunta. Los mínimos
 * evitan retrocesos: si una mejora los supera, se suben.
 *
 * Se mide `buscarEnBiblioteca`, el mismo camino de la herramienta. Lo que se probó
 * con embeddings está en `docs/decisiones/2027-01-busqueda-sin-embeddings.md`.
 */
const CASOS = [
  { nombre: "Preguntas de formuladores", consultas: consultasRecuperacion, minimos: { aciertosEn8: 0.72, mrr: 0.42 } },
  { nombre: "Búsquedas de Hugo", consultas: consultasDeHugo, minimos: { aciertosEn8: 0.91, mrr: 0.79 } },
  { nombre: "Lenguaje de persona", consultas: consultasDePersona, minimos: { aciertosEn8: 0.37, mrr: 0.12 } },
];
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

function medir(nombre: string, consultas: ConsultaEsperada[]) {
  const filas: { consulta: string; posicion: number | null; primero: string | null }[] = [];
  for (const c of consultas) {
    const { resultados } = buscarEnBiblioteca(piezas, c.consulta);
    const posicion = resultados.slice(0, 8).findIndex((r) => acierta(c, r)) + 1;
    filas.push({ consulta: c.consulta, posicion: posicion || null, primero: resultados[0]?.documento ?? null });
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
    const faltantes = CASOS.flatMap((x) => x.consultas).filter((c) => !fragmentos.some((f) => acierta(c, f)));
    expect(faltantes.map((c) => c.consulta)).toEqual([]);
  });

  it.each(CASOS)("ubica los pasajes esperados entre los primeros resultados: $nombre", ({ nombre, consultas, minimos }) => {
    const resumen = medir(nombre, consultas);
    expect(resumen.aciertosEn8).toBeGreaterThanOrEqual(minimos.aciertosEn8);
    expect(resumen.mrr).toBeGreaterThanOrEqual(minimos.mrr);
  }, LIMITE_MS);
});
