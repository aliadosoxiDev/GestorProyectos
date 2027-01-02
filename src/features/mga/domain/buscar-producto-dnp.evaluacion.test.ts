import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { catalogoDeHugo, catalogoDePersona, type ConsultaCatalogo } from "@test/fixtures/consultas-catalogo-dnp";
import { buscarProductos, type ProductoBuscable } from "./buscar-producto-dnp";

/**
 * Mide `buscarProductos` sobre el catálogo del DNP que se carga en la base
 * (`contenido/catalogo-dnp.json`), sin la línea del proyecto. Los mínimos evitan
 * retrocesos: si una mejora los supera, se suben. Lo que se probó con embeddings
 * está en `docs/decisiones/2027-01-busqueda-sin-embeddings.md`.
 */
type Catalogo = {
  productos: (Omit<ProductoBuscable, "programa" | "indicadores"> & { programaNombre: string })[];
  indicadores: { codigo: string; productoCodigo: string; nombre: string; principal: boolean }[];
};
const { productos, indicadores } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../contenido/catalogo-dnp.json"), "utf8")) as Catalogo;
const porProducto = Map.groupBy(indicadores, (i) => i.productoCodigo);
const catalogo: ProductoBuscable[] = productos.map((p) => ({ ...p, programa: p.programaNombre, indicadores: porProducto.get(p.codigo) ?? [] }));

function aciertosEn8(nombre: string, casos: ConsultaCatalogo[]) {
  const filas = casos.map(({ consulta, codigos }) => {
    const posicion = buscarProductos(catalogo, consulta, 8).findIndex((p) => codigos.includes(p.codigo)) + 1;
    return { consulta, posicion: posicion || null };
  });
  const aciertos = filas.filter((f) => f.posicion).length / filas.length;
  if (process.env.EVAL_DETALLE) console.table(filas);
  console.info(nombre, JSON.stringify({ preguntas: filas.length, aciertosEn8: Math.round(aciertos * 1000) / 1000 }));
  return aciertos;
}

// Mide aciertos, no velocidad: son muchas búsquedas seguidas y en el CI, con todo a la vez, pasaban de 5 segundos.
describe("evaluación de la búsqueda en el catálogo del DNP", { timeout: 20_000 }, () => {
  it("cada código esperado existe en el catálogo", () => {
    const codigos = new Set(catalogo.map((p) => p.codigo));
    expect([...catalogoDeHugo, ...catalogoDePersona].flatMap((c) => c.codigos).filter((c) => !codigos.has(c))).toEqual([]);
  });

  it("encuentra lo que Hugo busca", () => {
    expect(aciertosEn8("Catálogo, búsquedas de Hugo", catalogoDeHugo)).toBe(1);
  });

  it("no empeora con las palabras de una persona", () => {
    expect(aciertosEn8("Catálogo, lenguaje de persona", catalogoDePersona)).toBeGreaterThanOrEqual(0.4);
  });
});
