import { describe, expect, it } from "vitest";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { modeloMgaSchema } from "../schemas";
import { operarModelo } from "../operar";
import { armarModelo, type FuentesArmado } from "./armado";
import { revisarCoherencia } from "./coherencia";
import { aplicarOperacionesModelo, datosDelModelo, ID_OPERACION, type AutoriaCambio, type OperacionModelo } from "./operaciones";
import { revisarReferencias } from "./referencias";

/** La preparación del modelo (fase 6): alternativas, necesidades, riesgos, operación y beneficios. */

const AHORA = new Date("2026-12-19T12:00:00.000Z");

// Un contador para todo el archivo: varias llamadas seguidas no repiten ids.
let n = 0;
function autoria(autor: string | null = null): AutoriaCambio {
  return { autor, ahora: AHORA, nuevoId: () => `nuevo-${++n}` };
}

function operar(m: ModeloMga, operaciones: OperacionModelo[]) {
  const resultado = operarModelo(m, operaciones, autoria("u1"));
  if ("error" in resultado) throw new Error(resultado.error);
  return resultado;
}

const codigos = (m: ModeloMga) => revisarCoherencia(m, { municipios: ["Mistrató"], presupuesto: null }).map((o) => o.codigo);

describe("riesgos", () => {
  it("agrega un riesgo de una actividad y valida que apunte a una actividad", () => {
    const m = modeloCoherente();
    const riesgo: OperacionModelo = {
      op: "agregarRiesgo",
      nivel: "actividad",
      refId: "actividad",
      tipo: "costos",
      descripcion: " Alza  de precios ",
      probabilidad: 4,
      impacto: 2,
      efectos: "Menos pupitres",
      mitigacion: "Cotizar al firmar",
    };
    const { modelo, nuevos } = operar(m, [riesgo]);
    expect(modelo.preparacion.riesgos).toHaveLength(m.preparacion.riesgos.length + 1);
    expect(modelo.preparacion.riesgos.at(-1)).toMatchObject({ id: nuevos[0], nivel: "actividad", refId: "actividad", descripcion: "Alza de precios" });

    const mal = aplicarOperacionesModelo(m, [{ ...riesgo, refId: "producto" } as OperacionModelo], autoria());
    expect(mal).toEqual({ error: expect.stringContaining("el id de una actividad") });
    const proposito = aplicarOperacionesModelo(m, [{ ...riesgo, nivel: "proposito" } as OperacionModelo], autoria());
    expect(proposito).toEqual({ error: expect.stringContaining("refId va null") });
  });

  it("pasar un riesgo al objetivo general le quita la referencia", () => {
    const m = modeloCoherente();
    m.preparacion.riesgos[0] = { ...m.preparacion.riesgos[0], nivel: "componente", refId: "producto" };
    const { modelo } = operar(m, [{ op: "cambiarRiesgo", id: "riesgo", nivel: "proposito" }]);
    expect(modelo.preparacion.riesgos[0]).toMatchObject({ nivel: "proposito", refId: null });
  });

  it("quitar un producto se lleva sus riesgos y los de sus actividades", () => {
    const m = modeloCoherente();
    const { modelo, cambios } = operar(m, [{ op: "quitar", id: "producto" }]);
    expect(modelo.preparacion.riesgos.map((r) => r.id)).toEqual(["riesgo"]);
    expect(cambios[0]).toContain("con sus 2 riesgos");
  });

  it("revisarReferencias marca el riesgo que apunta a lo que no es de su nivel", () => {
    const m = modeloCoherente();
    m.preparacion.riesgos[0] = { ...m.preparacion.riesgos[0], nivel: "componente", refId: "actividad" };
    expect(revisarReferencias(m)).toEqual([expect.stringContaining("Retraso en la entrega")]);
  });
});

describe("alternativas", () => {
  it("elegir una deja las otras sin elegir, y la primera que se agrega queda elegida", () => {
    const m = modeloCoherente();
    m.preparacion.alternativas = [];
    const primera = operar(m, [{ op: "agregarAlternativa", nombre: "Comprar", descripcion: "", motivo: "", seleccionada: false }]);
    expect(primera.modelo.preparacion.alternativas[0].seleccionada).toBe(true);
    const segunda = operar(primera.modelo, [{ op: "agregarAlternativa", nombre: "Reparar", descripcion: "", motivo: "Dura menos", seleccionada: false }]);
    const [comprar, reparar] = segunda.modelo.preparacion.alternativas;
    const { modelo, cambios } = operar(segunda.modelo, [{ op: "cambiarAlternativa", id: reparar.id, seleccionada: true }]);
    expect(modelo.preparacion.alternativas.map((a) => [a.nombre, a.seleccionada])).toEqual([
      [comprar.nombre, false],
      ["Reparar", true],
    ]);
    expect(cambios[0]).toBe("eligió la alternativa «Reparar» como la del proyecto");
  });

  it("el costo de la elegida no se fija: sale del presupuesto, y no está entre las cifras", () => {
    const m = modeloCoherente();
    const resultado = aplicarOperacionesModelo(
      m,
      [{ op: "fijarDato", ruta: { dato: "costo_alternativa", id: "alternativa" }, valor: 5, respaldo: { tipo: "sin_respaldo", nota: null } }],
      autoria(),
    );
    expect(resultado).toEqual({ error: expect.stringContaining("sale del presupuesto") });
    expect(datosDelModelo(m).some((d) => d.ruta.dato === "costo_alternativa")).toBe(false);
  });
});

describe("necesidades y beneficios", () => {
  it("cambiar los años conserva las cifras de los que siguen", () => {
    const m = modeloCoherente();
    const { modelo } = operar(m, [{ op: "cambiarNecesidad", id: "necesidad", anios: [2027, 2026, 2026] }]);
    const [n] = modelo.preparacion.necesidades;
    expect(n.serie.map((s) => [s.anio, s.oferta.valor, s.demanda.valor])).toEqual([
      [2026, 60, 100],
      [2027, null, null],
    ]);
    expect(aplicarOperacionesModelo(m, [{ op: "cambiarNecesidad", id: "necesidad", anios: [1800] }], autoria())).toEqual({ error: "Los años van de 1990 a 2100." });
  });

  it("fija la oferta de un año y la cantidad de un beneficio con su ruta", () => {
    const m = modeloCoherente();
    const conBeneficio = operar(m, [{ op: "agregarBeneficio", tipo: "costo_evitado", descripcion: "Reparaciones evitadas", unidad: "pupitres", anios: [2027] }]);
    const id = conBeneficio.nuevos[0];
    const respaldo = { tipo: "confirmado" as const, por: "u1", cita: null };
    const { modelo, cambios } = operar(conBeneficio.modelo, [
      { op: "fijarDato", ruta: { dato: "oferta", id: "necesidad", anio: 2026 }, valor: 70, respaldo },
      { op: "fijarDato", ruta: { dato: "beneficio_cantidad", id, anio: 2027 }, valor: 12, respaldo },
    ]);
    expect(modelo.preparacion.necesidades[0].serie[0].oferta.valor).toBe(70);
    expect(modelo.preparacion.beneficios[0].serie[0].cantidad.valor).toBe(12);
    expect(cambios).toEqual(["fijó la oferta de «Pupitres» en 2026 en 70 (confirmado)", "fijó la cantidad de «Reparaciones evitadas» en 2027 en 12 (confirmado)"]);
    const cifras = datosDelModelo(modelo);
    expect(cifras.filter((d) => !d.clave).map((d) => d.nombre)).toEqual([
      "la oferta de «Pupitres» en 2026",
      "la demanda de «Pupitres» en 2026",
      "el costo anual de operación y mantenimiento",
      "la cantidad de «Reparaciones evitadas» en 2027",
      "el valor unitario de «Reparaciones evitadas» en 2027",
      "las personas de «Femenino»",
      "la meta de «Estudiantes con puesto adecuado»",
      "la meta de «Informes de interventoría realizados»",
    ]);
  });

  it("una ruta a un año que no está en la serie no lleva a nada", () => {
    const resultado = aplicarOperacionesModelo(
      modeloCoherente(),
      [{ op: "fijarDato", ruta: { dato: "demanda", id: "necesidad", anio: 2030 }, valor: 1, respaldo: { tipo: "sin_respaldo", nota: null } }],
      autoria(),
    );
    expect(resultado).toEqual({ error: expect.stringContaining("no está en el modelo") });
  });
});

describe("operación y mantenimiento", () => {
  it("se crea con su responsable, se cambia y se quita con su id", () => {
    const m = modeloCoherente();
    m.preparacion.operacion = null;
    expect(aplicarOperacionesModelo(m, [{ op: "operacion", descripcion: "Mantener" }], autoria())).toEqual({ error: "Quién opera y mantiene no puede quedar vacío." });
    const creada = operar(m, [{ op: "operacion", responsable: "Alcaldía", descripcion: "Mantener los pupitres" }]);
    expect(creada.modelo.preparacion.operacion).toMatchObject({ responsable: "Alcaldía", costoAnual: { valor: null } });
    expect(operar(creada.modelo, [{ op: "quitar", id: ID_OPERACION }]).modelo.preparacion.operacion).toBeNull();
  });
});

describe("coherencia de la preparación", () => {
  /** El modelo de base no trae de dónde sale la plata, y eso también se avisa. */
  const completo = () => {
    const m = modeloCoherente();
    m.programacion.fuentes = [{ id: "fuente", tipo: "oxi", entidad: "Contribuyente", vigencia: 2027, valor: m.preparacion.operacion!.costoAnual }];
    // Ni desarrolla el árbol más allá de lo directo.
    for (const nodos of [m.identificacion.causas, m.identificacion.efectos]) nodos.push({ id: `bajo-${nodos[0].id}`, texto: "Indirecto", padreId: nodos[0].id });
    return m;
  };

  it("el modelo completo no tiene observaciones", () => {
    expect(codigos(completo())).toEqual([]);
  });

  it("avisa lo que falta sin observaciones graves", () => {
    const m = completo();
    m.preparacion = { ...m.preparacion, alternativas: [], riesgos: [], operacion: null };
    const observaciones = revisarCoherencia(m, { municipios: ["Mistrató"], presupuesto: null });
    expect(observaciones.map((o) => o.codigo)).toEqual(["sin_alternativa", "sin_riesgos", "sin_operacion"]);
    expect(observaciones.every((o) => o.severidad !== "alta")).toBe(true);
  });

  it("marca la necesidad sin déficit, el riesgo sin mitigación y la alternativa descartada sin costo ni motivo", () => {
    const m = completo();
    m.preparacion.necesidades[0].serie[0].oferta = { ...m.preparacion.necesidades[0].serie[0].oferta, valor: 100 };
    m.preparacion.riesgos[0].mitigacion = "";
    m.preparacion.alternativas.push({ ...m.preparacion.alternativas[0], id: "otra", nombre: "Reparar", seleccionada: false, motivo: "", costoInversion: { ...m.preparacion.alternativas[0].costoInversion, valor: null } });
    expect(codigos(m)).toEqual(["necesidad_sin_deficit", "riesgo_sin_mitigacion", "alternativa_sin_costo", "alternativa_sin_motivo"]);
  });

  it("el modelo pasa el esquema", () => {
    expect(modeloMgaSchema.safeParse(modeloCoherente()).success).toBe(true);
  });

  it("un modelo guardado antes de la fase 6 se lee con la preparación vacía", () => {
    const viejo = structuredClone(modeloCoherente()) as unknown as { preparacion: Record<string, unknown> };
    viejo.preparacion = { productos: (viejo.preparacion as { productos: unknown }).productos };
    const leido = modeloMgaSchema.parse(viejo);
    expect(leido.preparacion).toMatchObject({ necesidades: [], alternativas: [], riesgos: [], operacion: null, beneficios: [] });
  });
});

describe("armado", () => {
  const fuentes: FuentesArmado = {
    proyecto: { municipios: ["Mistrató"] },
    idea: {
      id: "idea",
      perfil: {
        nombre: "Dotación de mobiliario escolar",
        resumen: "",
        problema: "Mobiliario deteriorado",
        causas: ["Sin reposición"],
        efectos: ["Deserción"],
        poblacion: { descripcion: "Estudiantes", cantidad: null, fuente: null },
        objetivoGeneral: "Ambientes adecuados",
        objetivosEspecificos: ["Renovar el mobiliario"],
        alternativa: { descripcion: "Comprar pupitres nuevos [1]", productos: ["Sedes dotadas"] },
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

  it("siembra la alternativa de la idea como la elegida", () => {
    const m = armarModelo(fuentes, null, AHORA, () => "id");
    expect(m.preparacion.alternativas).toEqual([expect.objectContaining({ nombre: "Dotación de mobiliario escolar", descripcion: "Comprar pupitres nuevos", seleccionada: true })]);
  });

  it("volver a armar conserva la preparación y los riesgos de lo que sigue", () => {
    let k = 0;
    const nuevoId = () => `id-${++k}`;
    const primero = armarModelo(fuentes, null, AHORA, nuevoId);
    const [producto] = primero.preparacion.productos;
    const editado = operar(primero, [
      { op: "agregarAlternativa", nombre: "Reparar", descripcion: "", motivo: "Dura menos", seleccionada: false },
      { op: "agregarRiesgo", nivel: "componente", refId: producto.id, tipo: "mercado", descripcion: "Sin proveedores", probabilidad: 2, impacto: 4, efectos: "", mitigacion: "Dos cotizaciones" },
      { op: "agregarRiesgo", nivel: "proposito", refId: null, tipo: "social", descripcion: "Rechazo", probabilidad: 1, impacto: 2, efectos: "", mitigacion: "Socializar" },
      { op: "operacion", responsable: "Alcaldía" },
    ]).modelo;
    // La idea cambia de productos: el producto con riesgo ya no sale de ninguna fuente.
    const otraIdea = { ...fuentes, idea: { ...fuentes.idea!, perfil: { ...fuentes.idea!.perfil, alternativa: { descripcion: "Comprar", productos: ["Aulas dotadas"] } } } };
    const rearmado = armarModelo(otraIdea, editado, AHORA, nuevoId);
    expect(rearmado.preparacion.alternativas.map((a) => a.nombre)).toEqual(["Dotación de mobiliario escolar", "Reparar"]);
    expect(rearmado.preparacion.riesgos.map((r) => r.descripcion)).toEqual(["Rechazo"]);
    expect(rearmado.preparacion.operacion?.responsable).toBe("Alcaldía");
    expect(revisarReferencias(rearmado)).toEqual([]);
  });
});
