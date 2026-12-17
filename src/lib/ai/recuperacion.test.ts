import { afterEach, expect, it, vi } from "vitest";
import { buscadorDe, fragmentar, fragmentosParaIndice, MAX_HOJA_INDEXADA, huellaTexto, indexarTramos, objetoCompatible, recuperar, terminosSinCobertura } from "./recuperacion";

vi.mock("@/env", () => ({ env: { EMBEDDINGS_URL: "http://localhost:8080/v1/embeddings", EMBEDDINGS_MODELO: "prueba" } }));
afterEach(() => vi.unstubAllGlobals());

const doc = { documento: "a", titulo: "Lista", version: "2", texto: "[Página 1]\nCompra de alimentos\n[Página 2]\nSuministro de pupitres para aulas" };

it("ubica texto por concepto, conserva página, versión y posición, sin cruzar páginas", async () => {
  const { resultados } = await recuperar([doc], "mobiliario escolar", 8, null);
  expect(resultados).toHaveLength(1);
  expect(resultados[0]).toMatchObject({ pagina: 2, version: "2", huella: huellaTexto(doc.texto) });
  expect(doc.texto.slice(resultados[0].desde)).toBe(resultados[0].fragmento);
  expect([...fragmentar(doc)][0].fragmento).not.toContain("pupitres");
});

it("conserva coincidencias en el borde de dos ventanas y elimina duplicados", async () => {
  const d = { ...doc, texto: " ".repeat(1196) + "garantía bancaria" };
  const salida = await recuperar([d, { ...d, documento: "otra" }], "garantía bancaria", 8, null);
  expect(salida.resultados).toHaveLength(1);
  expect(salida.resultados[0].fragmento).toContain("garantía bancaria");
});

it("reordena por coseno aunque el servicio entregue los vectores fuera de orden", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: [
    { index: 2, embedding: [0, 2] }, { index: 0, embedding: [0, 1] }, { index: 1, embedding: [1, 0] },
  ] })));
  const salida = await recuperar([doc], "equipar los salones");
  expect(salida.motor).toBe("híbrido");
  expect(salida.resultados.map((r) => r.pagina)).toEqual([2]);
});

it("conserva los resultados locales cuando falta un vector o el proveedor falla", async () => {
  for (const generar of [async () => [[1]], async () => { throw new Error("Sin servicio"); }]) {
    const salida = await recuperar([doc], "alimentos", 8, generar);
    expect(salida.motor).toContain("fallo");
    expect(salida.resultados[0].pagina).toBe(1);
  }
});

it("distingue bienes, sectores y contratos de interventoría", () => {
  const solicitud = "Dotación de mobiliario escolar";
  expect(objetoCompatible(solicitud, "Adquisición de pupitres para colegios")).toBe(true);
  expect(objetoCompatible(solicitud, "Dotación de computadores para colegios")).toBe(false);
  expect(objetoCompatible(solicitud, "Mobiliario para un hospital")).toBe(false);
  expect(objetoCompatible(solicitud, "Interventoría de dotación de mobiliario escolar")).toBe(false);
});

it("reporta solo palabras ausentes de todos los resultados, por término y por concepto", async () => {
  const textos = ["Suministro de pupitres para aulas", "Reparación de cubiertas"];
  expect(terminosSinCobertura("mobiliario escolar veredal 2025", textos)).toEqual(["veredal"]);
  expect(terminosSinCobertura("cubiertas en Mocoa", textos, ["Mocoa"])).toEqual([]);
  expect(terminosSinCobertura("cualquier cosa", [])).toEqual([]);
  const { sinCobertura } = await recuperar([doc], "pupitres de madera", 8, null);
  expect(sinCobertura).toEqual(["madera"]);
});

it("el buscador indexa en la primera consulta y reutiliza ese índice", async () => {
  const textos = [doc];
  const buscar = buscadorDe(textos);
  expect((await buscar("pupitres", 8, null)).resultados).toHaveLength(1);
  // Un texto que llega después no entra: el índice ya se armó.
  textos.push({ ...doc, documento: "b", texto: "Pupitres nuevos" });
  expect((await buscar("pupitres", 8, null)).resultados).toHaveLength(1);
  expect((await buscadorDe(textos)("pupitres", 8, null)).resultados).toHaveLength(2);
});

it("fragmentosParaIndice guarda los mismos fragmentos, términos y largos que el índice en memoria", () => {
  const texto = "[Página 1]\nCompra de alimentos para los comedores escolares\n[Página 2]\n" + "Suministro de pupitres para aulas. ".repeat(60);
  const fragmentos = fragmentosParaIndice(texto);
  const enMemoria = indexarTramos(fragmentar({ ...doc, texto }));
  // El índice en memoria descarta fragmentos repetidos. El de Postgres los guarda todos.
  const repetidos = [...fragmentar({ ...doc, texto })].length - enMemoria.length;
  expect(fragmentos).toHaveLength(enMemoria.length + repetidos);
  for (const t of enMemoria) {
    const f = fragmentos.find((x) => x.desde === t.tramo.desde)!;
    expect(f).toMatchObject({ pagina: t.tramo.pagina, texto: t.tramo.fragmento, largo: t.largo });
    expect(new Set(f.terminos.split(" "))).toEqual(new Set(t.frecuencias.keys()));
    expect(f.temas).toEqual([...t.temas.keys()].sort((a, b) => a - b));
  }
  expect(fragmentos.map((f) => f.orden)).toEqual(fragmentos.map((_, i) => i));
  expect(fragmentos[0]).toMatchObject({ pagina: 1, terminos: "compra alimento comedore escolar" });
});

it("fragmentosParaIndice deja de una pestaña enorme solo el comienzo, con su nombre y su encabezado", () => {
  const fila = "Sede | Municipio | Equipos\n";
  const catalogo = "## Hoja: Catalogo\nCodigo | Descripcion | Precio\n" + "AMP-1 | Router 4G | 1.200.000\n".repeat(Math.ceil(MAX_HOJA_INDEXADA / 29) + 10);
  const texto = "## Hoja: Cotizacion\n" + fila.repeat(100) + "\n" + catalogo + "\n## Hoja: Resumen\nTotal | 5\n";
  const fragmentos = fragmentosParaIndice(texto);
  const inicioCatalogo = texto.indexOf("## Hoja: Catalogo");
  const delCatalogo = fragmentos.filter((f) => f.desde + f.texto.length > inicioCatalogo && f.desde < texto.indexOf("## Hoja: Resumen"));
  expect(delCatalogo.length).toBeLessThanOrEqual(3);
  expect(delCatalogo.some((f) => f.texto.includes("Codigo | Descripcion | Precio"))).toBe(true);
  expect(fragmentos.some((f) => f.texto.includes("## Hoja: Resumen"))).toBe(true);
  expect(fragmentos.filter((f) => f.desde < inicioCatalogo).length).toBeGreaterThan(1);
  expect(fragmentos.map((f) => f.orden)).toEqual(fragmentos.map((_, i) => i));
});
