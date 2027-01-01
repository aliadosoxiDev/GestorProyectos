import { describe, expect, it } from "vitest";
import type { CapituloDocumento, EdicionFase } from "@/db/schema";
import { aplicarOperacionesCapitulo, cambiosVigentes, etiquetaEdicion, mismoValor, notaDeEdicion, registroEdiciones } from "./edicion";

const capitulo = (): CapituloDocumento => ({
  id: "justificacion",
  bloques: [{ tipo: "parrafo", texto: "El municipio tiene 12.000 habitantes según el DANE." }],
  apartados: [
    {
      nivel: 2,
      titulo: "Situación actual",
      bloques: [
        { tipo: "lista", items: ["Sede A sin techo", "Sede B sin baños"] },
        { tipo: "tabla", titulo: "Sedes", columnas: ["Sede", "Estudiantes"], filas: [["A", "120"], ["B", "80"]], fuente: "SIMAT 2025" },
      ],
    },
  ],
});

describe("aplicarOperacionesCapitulo", () => {
  it("reemplaza un fragmento único y guarda el antes y el después", () => {
    const r = aplicarOperacionesCapitulo(capitulo(), [{ operacion: "reemplazar", buscar: "12.000", reemplazo: "12.480" }]);
    if ("error" in r) throw new Error(r.error);
    expect(r.capitulo.bloques[0]).toEqual({ tipo: "parrafo", texto: "El municipio tiene 12.480 habitantes según el DANE." });
    expect(r.fragmentos).toEqual([
      { antes: "El municipio tiene 12.000 habitantes según el DANE.", despues: "El municipio tiene 12.480 habitantes según el DANE." },
    ]);
  });

  it("no cambia nada si el texto no está, se repite o una operación falla", () => {
    const original = capitulo();
    expect(aplicarOperacionesCapitulo(original, [{ operacion: "reemplazar", buscar: "Bogotá", reemplazo: "x" }])).toMatchObject({ error: expect.stringContaining("No encontré") });
    expect(aplicarOperacionesCapitulo(original, [{ operacion: "reemplazar", buscar: "Sede", reemplazo: "x" }])).toMatchObject({ error: expect.stringContaining("veces") });
    const r = aplicarOperacionesCapitulo(original, [
      { operacion: "reemplazar", buscar: "12.000", reemplazo: "12.480" },
      { operacion: "agregarFila", tabla: "Sedes", celdas: ["C"] },
    ]);
    expect(r).toMatchObject({ error: expect.stringContaining("Operación 2") });
    expect(original).toEqual(capitulo());
  });

  it("agrega un párrafo después de un texto o al comienzo de un apartado, y filas a una tabla", () => {
    const r = aplicarOperacionesCapitulo(capitulo(), [
      { operacion: "agregarParrafo", despuesDe: "Situación actual", texto: "Dos sedes están en riesgo." },
      { operacion: "agregarParrafo", despuesDe: "según el DANE", texto: "La mitad vive en zona rural." },
      { operacion: "agregarFila", tabla: "sedes", celdas: ["C", "45"] },
      { operacion: "quitarFila", tabla: "Sedes", fila: 1 },
    ]);
    if ("error" in r) throw new Error(r.error);
    expect(r.capitulo.bloques.map((b) => b.tipo === "parrafo" && b.texto)).toEqual([
      "El municipio tiene 12.000 habitantes según el DANE.",
      "La mitad vive en zona rural.",
    ]);
    const [primero, , tabla] = r.capitulo.apartados[0].bloques;
    expect(primero).toEqual({ tipo: "parrafo", texto: "Dos sedes están en riesgo." });
    expect(tabla.tipo === "tabla" && tabla.filas).toEqual([["B", "80"], ["C", "45"]]);
  });

  it("borrar un ítem entero lo quita de la lista", () => {
    const r = aplicarOperacionesCapitulo(capitulo(), [{ operacion: "reemplazar", buscar: "Sede B sin baños", reemplazo: "" }]);
    if ("error" in r) throw new Error(r.error);
    const lista = r.capitulo.apartados[0].bloques[0];
    expect(lista.tipo === "lista" && lista.items).toEqual(["Sede A sin techo"]);
    expect(r.fragmentos).toEqual([{ antes: "Sede B sin baños", despues: null }]);
  });
});

describe("mismoValor", () => {
  it("no depende del orden de las claves, como devuelve Postgres un jsonb", () => {
    expect(mismoValor({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(mismoValor({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe("registroEdiciones", () => {
  const requisito = (de: "cumple" | "parcial" | "no_cumple", a: "cumple" | "parcial" | "no_cumple") => ({
    tipo: "requisito" as const,
    evaluacionId: "e1",
    codigo: "R-03",
    nombre: "CDP",
    antes: { veredicto: de, justificacion: de, accionRequerida: null, documentosSoporte: [] },
    despues: { veredicto: a, justificacion: a, accionRequerida: null, documentosSoporte: [] },
  });

  it("junta dos cambios al mismo requisito con el antes del primero y suelta los que vuelven a como estaban", () => {
    const r = registroEdiciones();
    r.anotar(requisito("no_cumple", "parcial"));
    r.anotar(requisito("parcial", "cumple"));
    expect(r.todas()).toEqual([{ ...requisito("no_cumple", "cumple") }]);
    expect(r.requisito("e1", "R-03")?.veredicto).toBe("cumple");
    r.anotar(requisito("cumple", "no_cumple"));
    expect(r.todas()).toEqual([]);
  });
});

describe("cambiosVigentes y notaDeEdicion", () => {
  const edicion: EdicionFase = {
    tipo: "capitulo",
    formulacionId: "f1",
    capitulo: "justificacion",
    antes: capitulo(),
    despues: capitulo(),
    fragmentos: [],
  };

  it("cuentan lo que no se deshizo, de esa formulación", () => {
    expect(cambiosVigentes([{ edicion: [edicion] }, { edicion: [edicion], deshecha: {} }], { formulacionId: "f1" })).toEqual(["justificacion"]);
    expect(cambiosVigentes([{ edicion: [edicion] }], { formulacionId: "f2" })).toEqual([]);
    expect(notaDeEdicion({ edicion: [edicion], deshecha: { en: "", por: "" } })).toBe("(Hugo cambió el capítulo Justificación, pero el equipo lo deshizo.)");
    // Lo que llegó de Claude no se le atribuye a Hugo.
    expect(notaDeEdicion({ edicion: [edicion], texto: "**Nota escrita en Claude.** Cambié una frase." })).toBe("(Claude cambió el capítulo Justificación.)");
  });
});

describe("estimados del presupuesto en el registro", () => {
  const fuente = (referencia: string) => ({ origen: "estimado" as const, referencia, fecha: "2026-12-14" });
  const cifra = (partidaId: string, valor: number, referencia = "SECOP") => ({
    donde: { campo: "partida_precio", partidaId, valor },
    etiqueta: `precio de ${partidaId}`,
    antes: null,
    fuente: fuente(referencia),
  });

  it("junta las cifras de varias llamadas y se queda con el último valor de cada una", () => {
    const r = registroEdiciones();
    r.anotar({ tipo: "presupuesto", proyectoId: "x", cifras: [cifra("p1", 100), cifra("p2", 200)] });
    r.anotar({ tipo: "presupuesto", proyectoId: "x", cifras: [cifra("p1", 150, "Otra base")] });
    const [edicion] = r.todas();
    expect(edicion.tipo === "presupuesto" && edicion.cifras.map((c) => [c.donde.partidaId, c.donde.valor])).toEqual([
      ["p1", 150],
      ["p2", 200],
    ]);
    expect(r.estimadas("x")).toHaveLength(2);
    expect(r.estimadas("otro")).toEqual([]);
  });

  it("los estimados no cuentan como requisitos corregidos y se nombran en la nota", () => {
    const edicion: EdicionFase = { tipo: "presupuesto", proyectoId: "x", cifras: [cifra("p1", 100), cifra("p2", 200)] };
    expect(cambiosVigentes([{ edicion: [edicion] }], { evaluacionId: "e1" })).toEqual([]);
    expect(notaDeEdicion({ edicion: [edicion] })).toBe("(Hugo cambió 2 cifras estimadas del presupuesto (precio de p1, precio de p2).)");
  });
  it("una cifra corregida dos veces en el turno conserva el valor y la fuente que tenía al empezar", () => {
    const r = registroEdiciones();
    const delEquipo = { origen: "equipo" as const, referencia: "Paula", fecha: "2026-12-10" };
    r.anotar({ tipo: "presupuesto", proyectoId: "x", cifras: [{ ...cifra("p1", 150), antes: delEquipo, valorAntes: 100 }] });
    r.anotar({ tipo: "presupuesto", proyectoId: "x", cifras: [{ ...cifra("p1", 180), antes: fuente("SECOP"), valorAntes: 150 }] });
    const [edicion] = r.todas();
    expect(edicion.tipo === "presupuesto" && edicion.cifras).toEqual([{ ...cifra("p1", 180), antes: delEquipo, valorAntes: 100 }]);
    expect(etiquetaEdicion(edicion)).toBe("una cifra corregida del presupuesto");
  });

  it("un estimado que después se corrige en el mismo turno sigue siendo un vacío para deshacer", () => {
    const r = registroEdiciones();
    r.anotar({ tipo: "presupuesto", proyectoId: "x", cifras: [cifra("p1", 150)] });
    r.anotar({ tipo: "presupuesto", proyectoId: "x", cifras: [{ ...cifra("p1", 180), antes: fuente("SECOP"), valorAntes: 150 }] });
    const [edicion] = r.todas();
    expect(edicion.tipo === "presupuesto" && edicion.cifras[0]).toEqual(cifra("p1", 180));
  });

  it("nombra si las cifras se estimaron, se corrigieron o las dos", () => {
    const corregida = { ...cifra("p2", 200), valorAntes: 100 };
    expect(etiquetaEdicion({ tipo: "presupuesto", proyectoId: "x", cifras: [cifra("p1", 100), corregida] })).toBe("2 cifras cambiadas del presupuesto");
    expect(etiquetaEdicion({ tipo: "presupuesto", proyectoId: "x", cifras: [corregida, { ...corregida, donde: { ...corregida.donde, partidaId: "p3" } }] })).toBe(
      "2 cifras corregidas del presupuesto",
    );
  });
});

describe("registroEdiciones con el modelo MGA", () => {
  const modelo = (problema: string) => ({ identificacion: { problema: { enunciado: problema } } }) as never;

  it("junta los cambios del turno con el antes del primero y lo que Hugo vuelve a leer ya los trae", () => {
    const registro = registroEdiciones();
    registro.anotar({ tipo: "modelo", proyectoId: "p", antes: modelo("A"), despues: modelo("B"), cambios: ["uno"] });
    registro.anotar({ tipo: "modelo", proyectoId: "p", antes: modelo("A"), despues: modelo("C"), cambios: ["dos"] });
    expect(registro.modelo("p")).toEqual(modelo("C"));
    expect(registro.todas()).toEqual([{ tipo: "modelo", proyectoId: "p", antes: modelo("A"), despues: modelo("C"), cambios: ["uno", "dos"] }]);
    expect(notaDeEdicion({ edicion: registro.todas() })).toBe("(Hugo cambió el modelo MGA: uno, dos.)");

    // Volver a como estaba no deja cambio.
    registro.anotar({ tipo: "modelo", proyectoId: "p", antes: modelo("A"), despues: modelo("A"), cambios: ["tres"] });
    expect(registro.todas()).toEqual([]);
  });
});
