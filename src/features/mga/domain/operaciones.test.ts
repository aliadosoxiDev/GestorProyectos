import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { describe, expect, it } from "vitest";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { modeloMgaSchema } from "../schemas";
import { operarModelo } from "../operar";
import { armarModelo, type FuentesArmado } from "./armado";
import { aplicarOperacionesModelo, datosDelModelo, type AutoriaCambio, type OperacionModelo } from "./operaciones";

const AHORA = new Date("2026-12-18T12:00:00.000Z");

function autoria(autor: string | null = null): AutoriaCambio {
  let n = 0;
  return { autor, ahora: AHORA, nuevoId: () => `nuevo-${++n}` };
}

const fuentes: FuentesArmado = {
  proyecto: { municipios: ["Pijao", "Córdoba"] },
  idea: {
    id: "idea-1",
    perfil: {
      nombre: "Dotación",
      resumen: "",
      problema: "Bajo rendimiento escolar",
      causas: ["Mobiliario deteriorado", "Falta de equipos"],
      efectos: ["Deserción"],
      poblacion: { descripcion: "Estudiantes", cantidad: 387, fuente: "SIMAT" },
      objetivoGeneral: "Mejorar el rendimiento",
      objetivosEspecificos: ["Renovar el mobiliario", "Dotar de equipos"],
      alternativa: { descripcion: "", productos: ["Sedes con mobiliario", "Sedes con equipos", "Docentes formados"] },
      localizacion: "",
      vinculoEmergencia: null,
      alineacion: [],
      costoEstimado: null,
      clasificacion: { modalidad: null, lineaInversion: null, tipoIntervencion: null, tipologia: null, fase: null, justificacion: "" },
      soportes: [],
      vacios: [],
      fuentes: [],
    },
  },
  formulacion: null,
  presupuesto: null,
};

function modelo(): ModeloMga {
  let n = 0;
  return armarModelo(fuentes, null, AHORA, () => `id-${++n}`);
}

describe("aplicarOperacionesModelo", () => {
  it("deja un solo producto principal y permite quitarlo", () => {
    const m = modeloCoherente();
    m.preparacion.productos.push({ ...m.preparacion.productos[0], id: "otro", indicadores: [], actividades: [], principal: true });
    const elegido = aplicarOperacionesModelo(m, [{ op: "cambiarProducto", id: "producto", principal: true }], autoria());
    if ("error" in elegido) throw new Error(elegido.error);
    expect(elegido.modelo.preparacion.productos.map((p) => p.principal)).toEqual([true, undefined]);
    const quitado = aplicarOperacionesModelo(elegido.modelo, [{ op: "cambiarProducto", id: "producto", principal: false }], autoria());
    if ("error" in quitado) throw new Error(quitado.error);
    expect(quitado.modelo.preparacion.productos.some((p) => p.principal)).toBe(false);
  });

  it("ata un producto a su objetivo, le pone código y le agrega un indicador", () => {
    const m = modelo();
    const [producto] = m.preparacion.productos;
    const [objetivo] = m.identificacion.objetivosEspecificos;
    const resultado = aplicarOperacionesModelo(
      m,
      [
        { op: "cambiarProducto", id: producto.id, objetivoId: objetivo.id, codigoDnp: " 2201006 ", sitioIds: [m.sitios[0].id] },
        { op: "agregarIndicador", productoId: producto.id, nombre: "Sedes dotadas", codigoDnp: "220100600", unidad: "Número" },
      ],
      autoria(),
    );
    if ("error" in resultado) throw new Error(resultado.error);
    const cambiado = resultado.modelo.preparacion.productos[0];
    expect(cambiado).toMatchObject({ objetivoId: objetivo.id, codigoDnp: "2201006", sitioIds: [m.sitios[0].id] });
    expect(cambiado.indicadores).toEqual([
      { id: "nuevo-1", codigoDnp: "220100600", nombre: "Sedes dotadas", unidad: "Número", meta: expect.objectContaining({ valor: null }) },
    ]);
    expect(resultado.nuevos).toEqual(["nuevo-1"]);
    expect(resultado.cambios[0]).toContain("lo ató al objetivo «Renovar el mobiliario»");
    // El original no cambia.
    expect(m.preparacion.productos[0].objetivoId).toBeNull();
  });

  it("al quitar una causa directa se lleva sus indirectas y la saca de los objetivos", () => {
    const m = modelo();
    const [causa] = m.identificacion.causas;
    const conHija = aplicarOperacionesModelo(m, [{ op: "agregarNodo", arbol: "causas", texto: "Sin mantenimiento", padreId: causa.id }], autoria());
    if ("error" in conHija) throw new Error(conHija.error);
    expect(conHija.modelo.identificacion.objetivosEspecificos[0].causaIds).toEqual([causa.id]);

    const resultado = aplicarOperacionesModelo(conHija.modelo, [{ op: "quitar", id: causa.id }], autoria());
    if ("error" in resultado) throw new Error(resultado.error);
    expect(resultado.modelo.identificacion.causas.map((c) => c.texto)).toEqual(["Falta de equipos"]);
    expect(resultado.modelo.identificacion.objetivosEspecificos[0].causaIds).toEqual([]);
    expect(resultado.cambios).toEqual(["quitó la causa «Mobiliario deteriorado» con su indirecta"]);
  });

  it("al quitar un objetivo o un sitio no deja referencias colgando", () => {
    const m = modelo();
    const [objetivo] = m.identificacion.objetivosEspecificos;
    const [sitio] = m.sitios;
    const atado = aplicarOperacionesModelo(m, [{ op: "cambiarProducto", id: m.preparacion.productos[0].id, objetivoId: objetivo.id, sitioIds: [sitio.id] }], autoria());
    if ("error" in atado) throw new Error(atado.error);
    const resultado = aplicarOperacionesModelo(atado.modelo, [{ op: "quitar", id: objetivo.id }, { op: "quitar", id: sitio.id }], autoria());
    if ("error" in resultado) throw new Error(resultado.error);
    expect(resultado.modelo.preparacion.productos[0]).toMatchObject({ objetivoId: null, sitioIds: [] });
  });

  it("rechaza todo si una operación falla o deja una referencia rota", () => {
    const m = modelo();
    const errores = [
      aplicarOperacionesModelo(m, [{ op: "texto", campo: "problema", texto: "Nuevo" }, { op: "quitar", id: "no-existe" }], autoria()),
      aplicarOperacionesModelo(m, [{ op: "cambiarProducto", id: m.preparacion.productos[0].id, objetivoId: "no-existe" }], autoria()),
      aplicarOperacionesModelo(m, [{ op: "texto", campo: "objetivoGeneral", texto: "   " }], autoria()),
    ];
    for (const e of errores) expect(e).toHaveProperty("error");
    expect(errores[0]).toEqual({ error: expect.stringContaining("Operación 2:") });
    expect(errores[1]).toEqual({ error: expect.stringContaining("atiende un objetivo que no existe") });
  });

  it("una causa indirecta solo cuelga de una directa", () => {
    const m = modelo();
    const [a, b] = m.identificacion.causas;
    const hija = aplicarOperacionesModelo(m, [{ op: "cambiarNodo", id: b.id, padreId: a.id }], autoria());
    if ("error" in hija) throw new Error(hija.error);
    expect(aplicarOperacionesModelo(hija.modelo, [{ op: "agregarNodo", arbol: "causas", texto: "Nieta", padreId: b.id }], autoria())).toHaveProperty("error");
  });

  it("fija una cifra con su respaldo y quién la fijó", () => {
    const m = modelo();
    const respaldo = { tipo: "confirmado" as const, por: "u1", cita: null };
    const resultado = aplicarOperacionesModelo(m, [{ op: "fijarDato", ruta: { dato: "beneficiarios", id: m.sitios[1].id }, valor: 120, respaldo }], autoria("u1"));
    if ("error" in resultado) throw new Error(resultado.error);
    expect(resultado.modelo.sitios[1].beneficiarios).toEqual({ valor: 120, respaldo, actualizadoPor: "u1", actualizadoEn: AHORA.toISOString() });
    expect(resultado.cambios).toEqual(["fijó los beneficiarios de Córdoba en 120 (confirmado)"]);

    const sinRespaldo = { tipo: "sin_respaldo" as const, nota: null };
    expect(aplicarOperacionesModelo(m, [{ op: "fijarDato", ruta: { dato: "magnitud" }, valor: 5, respaldo: sinRespaldo }], autoria())).toHaveProperty("error");
    expect(aplicarOperacionesModelo(m, [{ op: "fijarDato", ruta: { dato: "poblacion_objetivo" }, valor: -1, respaldo: sinRespaldo }], autoria())).toHaveProperty("error");
    expect(aplicarOperacionesModelo(m, [{ op: "fijarDato", ruta: { dato: "meta", id: "no-existe" }, valor: 1, respaldo: sinRespaldo }], autoria())).toHaveProperty("error");
  });

  it("mueve una actividad de producto y el resultado sigue cumpliendo el esquema", () => {
    const m = modelo();
    const [p1, p2] = m.preparacion.productos;
    const resultado = operarModelo(
      m,
      [
        { op: "agregarActividad", productoId: p1.id, nombre: "Compra", etapa: "inversion" },
        { op: "agregarSitio", nombre: "IE La Esperanza", municipio: "Pijao", codigoOficial: "163548000123" },
      ],
      autoria(),
    );
    if ("error" in resultado) throw new Error(resultado.error);
    const movida = operarModelo(resultado.modelo, [{ op: "cambiarActividad", id: resultado.nuevos[0], productoId: p2.id }], autoria());
    if ("error" in movida) throw new Error(movida.error);
    expect(movida.modelo.preparacion.productos[0].actividades).toEqual([]);
    expect(movida.modelo.preparacion.productos[1].actividades.map((a) => a.nombre)).toEqual(["Compra"]);
    expect(modeloMgaSchema.safeParse(movida.modelo).success).toBe(true);
  });

  it("un ítem del presupuesto es de una sola actividad y no la sigue a otro componente", () => {
    const m = modelo();
    const [p1, p2] = m.preparacion.productos;
    p1.componenteId = "c1";
    p2.componenteId = "c2";
    p1.actividades = ["compra", "montaje"].map((id) => ({ id, nombre: id, etapa: "inversion", cronogramaId: null }));
    const operar = (previo: ModeloMga, op: OperacionModelo) => {
      const r = operarModelo(previo, [op], autoria());
      if ("error" in r) throw new Error(r.error);
      return r;
    };
    const primera = operar(m, { op: "cambiarActividad", id: "compra", partidaIds: ["a", "b", "b"] });
    expect(primera.cambios[0]).toContain("2 ítems");
    const segunda = operar(primera.modelo, { op: "cambiarActividad", id: "montaje", partidaIds: ["b"] }).modelo;
    expect(segunda.preparacion.productos[0].actividades.map((a) => a.partidaIds)).toEqual([["a"], ["b"]]);
    const movida = operar(segunda, { op: "cambiarActividad", id: "montaje", productoId: p2.id }).modelo;
    expect(movida.preparacion.productos[1].actividades.at(-1)).not.toHaveProperty("partidaIds");
  });

  it("lista las cifras del modelo en el orden del panel", () => {
    const m = modelo();
    expect(datosDelModelo(m).map((d) => d.nombre)).toEqual([
      "la magnitud del problema",
      "la población afectada",
      "la población objetivo",
      "los beneficiarios de Pijao",
      "los beneficiarios de Córdoba",
    ]);
  });
});
