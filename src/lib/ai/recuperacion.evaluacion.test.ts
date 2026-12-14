import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { consultasRecuperacion, type ConsultaEsperada } from "@test/fixtures/consultas-recuperacion";
import { fragmentar, recuperar, type TextoConsultable } from "./recuperacion";

/**
 * Mide la recuperación local sobre la biblioteca de referencia real, sin red.
 * `pnpm eval:recuperacion` imprime el detalle por pregunta. Los mínimos
 * evitan retrocesos: si una mejora los supera, se suben.
 */
const MINIMOS = { aciertosEn8: 0.72, mrr: 0.42 };

const RAIZ = path.resolve(import.meta.dirname, "../../../contenido/referencia/textos");
const textos: TextoConsultable[] = readdirSync(RAIZ, { recursive: true, encoding: "utf8" })
  .filter((archivo) => archivo.endsWith(".md"))
  .map((archivo) => ({
    documento: archivo.replace(/\.md$/, "").split(path.sep).join("/"),
    titulo: archivo,
    version: null,
    texto: readFileSync(path.join(RAIZ, archivo), "utf8"),
  }));

const plano = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");
const acierta = (c: ConsultaEsperada, r: { documento: string; fragmento: string }) =>
  c.esperados.some((e) => (!e.documento || r.documento.startsWith(e.documento)) && plano(r.fragmento).includes(plano(e.contiene)));

describe("evaluación de la recuperación", () => {
  it("cada pasaje esperado existe dentro de un fragmento del corpus", () => {
    const fragmentos = textos.flatMap((t) => [...fragmentar(t)]);
    const faltantes = consultasRecuperacion.filter((c) => !fragmentos.some((f) => acierta(c, f)));
    expect(faltantes.map((c) => c.consulta)).toEqual([]);
  });

  it("ubica los pasajes esperados entre los primeros resultados", async () => {
    const filas: { consulta: string; posicion: number | null; primero: string | null }[] = [];
    for (const c of consultasRecuperacion) {
      const { resultados } = await recuperar(textos, c.consulta, 8, null);
      const posicion = resultados.findIndex((r) => acierta(c, r)) + 1;
      filas.push({ consulta: c.consulta, posicion: posicion || null, primero: resultados[0]?.documento ?? null });
    }
    const total = filas.length;
    const en = (k: number) => filas.filter((f) => f.posicion && f.posicion <= k).length / total;
    const mrr = filas.reduce((s, f) => s + (f.posicion ? 1 / f.posicion : 0), 0) / total;
    const resumen = { preguntas: total, aciertosEn1: en(1), aciertosEn3: en(3), aciertosEn8: en(8), mrr };
    if (process.env.EVAL_DETALLE) console.table(filas);
    console.info("Recuperación", JSON.stringify(resumen, (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v)));
    expect(resumen.aciertosEn8).toBeGreaterThanOrEqual(MINIMOS.aciertosEn8);
    expect(resumen.mrr).toBeGreaterThanOrEqual(MINIMOS.mrr);
  });
});
