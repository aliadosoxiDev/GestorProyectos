import { describe, expect, it } from "vitest";
import type { PerfilIdea } from "@/db/schema/ideaciones";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";
import { modeloMgaSchema } from "../schemas";
import { aplicarOperacionesModelo } from "./operaciones";
import { armarModelo, fuentesCambiaron, fuentesDe, instrumentoDe, sinCitas, type FuentesArmado } from "./armado";
import { revisarReferencias } from "./referencias";

const AHORA = new Date("2026-12-18T12:00:00.000Z");

function contador() {
  let n = 0;
  return () => `id-${++n}`;
}

const perfil: PerfilIdea = {
  nombre: "Dotación de sedes educativas",
  resumen: "",
  problema: "Bajo rendimiento escolar en las sedes rurales",
  causas: ["Mobiliario deteriorado", "Falta de equipos de cómputo"],
  efectos: ["Deserción escolar"],
  poblacion: { descripcion: "Estudiantes de primaria", cantidad: 387, fuente: "Matrícula SIMAT 2026" },
  objetivoGeneral: "Mejorar el rendimiento escolar",
  objetivosEspecificos: ["Renovar el mobiliario", "Dotar de equipos de cómputo"],
  alternativa: { descripcion: "", productos: ["Sedes dotadas con mobiliario", "Sedes dotadas con equipos"] },
  localizacion: "",
  vinculoEmergencia: null,
  alineacion: [
    { instrumento: "Plan Nacional de Desarrollo", como: "Educación de calidad" },
    { instrumento: "Plan de Desarrollo Municipal", como: "Programa Escuela rural" },
  ],
  costoEstimado: null,
  clasificacion: { modalidad: null, lineaInversion: null, tipoIntervencion: null, tipologia: null, fase: null, justificacion: "" },
  soportes: [],
  vacios: [],
  fuentes: [],
};

const presupuesto: Presupuesto = {
  componentes: [
    { id: "c1", nombre: "Mobiliario escolar", partidas: [] },
    { id: "c2", nombre: "Equipos de cómputo", partidas: [] },
  ],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0,
  fuenteContingente: null,
};

const soloIdea: FuentesArmado = {
  proyecto: { municipios: ["Pijao"] },
  idea: { id: "idea-1", perfil },
  formulacion: null,
  presupuesto: null,
};

describe("armarModelo", () => {
  it("con solo la idea aprobada arma identificación, sitios y productos de la idea", () => {
    const modelo = armarModelo(soloIdea, null, AHORA, contador());

    expect(modelo.identificacion.problema.enunciado).toBe(perfil.problema);
    expect(modelo.identificacion.causas.map((c) => [c.texto, c.padreId])).toEqual([
      ["Mobiliario deteriorado", null],
      ["Falta de equipos de cómputo", null],
    ]);
    // Tantos objetivos como causas directas: cada uno atiende la de su posición.
    const [c1, c2] = modelo.identificacion.causas;
    expect(modelo.identificacion.objetivosEspecificos.map((o) => o.causaIds)).toEqual([[c1.id], [c2.id]]);
    // La cantidad de la idea queda como población objetivo, sin respaldo y con la fuente que escribió Hugo.
    expect(modelo.identificacion.poblacion.objetivo).toEqual({
      valor: 387,
      respaldo: { tipo: "sin_respaldo", nota: "Matrícula SIMAT 2026" },
      actualizadoPor: null,
      actualizadoEn: AHORA.toISOString(),
    });
    expect(modelo.sitios.map((s) => s.municipio)).toEqual(["Pijao"]);
    const [o1, o2] = modelo.identificacion.objetivosEspecificos;
    expect(modelo.preparacion.productos.map((p) => [p.nombre, p.objetivoId, p.sitioIds, p.componenteId])).toEqual([
      ["Sedes dotadas con mobiliario", o1.id, [modelo.sitios[0].id], null],
      ["Sedes dotadas con equipos", o2.id, [modelo.sitios[0].id], null],
    ]);
    expect(modelo.identificacion.alineacion.map((a) => a.instrumento)).toEqual(["pnd", "municipal"]);
    expect(revisarReferencias(modelo)).toEqual([]);
    expect(modeloMgaSchema.safeParse(modelo).success).toBe(true);
  });

  it("los árboles de la formulación mandan sobre la idea y los componentes del presupuesto son los productos", () => {
    const fuentes: FuentesArmado = {
      ...soloIdea,
      proyecto: { municipios: ["Pijao", "Córdoba"] },
      formulacion: {
        id: "f1",
        arbolProblemas: {
          centro: "Ambientes escolares inadecuados",
          causas: [{ texto: "Mobiliario deteriorado", hijos: ["Sin mantenimiento desde 2015"] }],
          efectos: [{ texto: "Deserción escolar", hijos: [] }],
        },
        arbolObjetivos: {
          centro: "Ambientes escolares adecuados",
          causas: [{ texto: "Mobiliario renovado", hijos: [] }],
          efectos: [],
        },
      },
      presupuesto: {
        version: 3,
        presupuesto,
        cronograma: {
          actividades: [
            { id: "a1", etapa: "ejecucion", nombre: "Entrega del mobiliario", responsable: "", inicio: 0, semanas: 4, componenteId: "c1", fuente: null },
            { id: "a2", etapa: "gerencia", nombre: "Gerencia", responsable: "", inicio: 0, semanas: 4, componenteId: null, fuente: null },
          ],
        },
      },
    };
    const modelo = armarModelo(fuentes, null, AHORA, contador());

    expect(modelo.identificacion.problema.enunciado).toBe("Ambientes escolares inadecuados");
    const [directa, indirecta] = modelo.identificacion.causas;
    expect(indirecta).toMatchObject({ texto: "Sin mantenimiento desde 2015", padreId: directa.id });
    expect(modelo.identificacion.objetivoGeneral).toBe("Ambientes escolares adecuados");
    expect(modelo.identificacion.objetivosEspecificos).toEqual([{ id: expect.any(String), texto: "Mobiliario renovado", causaIds: [directa.id] }]);

    const productos = modelo.preparacion.productos;
    expect(productos.map((p) => [p.nombre, p.componenteId])).toEqual([
      ["Mobiliario escolar", "c1"],
      ["Equipos de cómputo", "c2"],
    ]);
    // Dos productos y un objetivo, dos sitios: nada se ata a ciegas.
    expect(productos.every((p) => p.objetivoId === null && p.sitioIds.length === 0)).toBe(true);
    expect(productos[0].actividades).toEqual([{ id: expect.any(String), nombre: "Entrega del mobiliario", etapa: "inversion", cronogramaId: "a1" }]);
    expect(productos[1].actividades).toEqual([]);
    expect(revisarReferencias(modelo)).toEqual([]);
    expect(fuentesDe(fuentes)).toEqual({ ideacionId: "idea-1", formulacionId: "f1", presupuestoVersion: 3, alcance: null });
  });

  it("al volver a armar conserva lo editado que sigue teniendo sentido", () => {
    const anterior = armarModelo(soloIdea, null, AHORA, contador());
    const [producto] = anterior.preparacion.productos;
    const editado = aplicarOperacionesModelo(
      anterior,
      [
        { op: "agregarSitio", nombre: "IE La Esperanza", municipio: "Pijao", codigoOficial: null },
        { op: "agregarSitio", nombre: "IE Lejana", municipio: "Génova", codigoOficial: null },
        { op: "cambiarProducto", id: producto.id, codigoDnp: "2201006", unidad: "Número", principal: true },
        { op: "agregarIndicador", productoId: producto.id, nombre: "Sedes dotadas", codigoDnp: null, unidad: null },
        { op: "agregarActividad", productoId: producto.id, nombre: "Compra", etapa: "inversion" },
        { op: "agregarNodo", arbol: "causas", texto: "Causa agregada a mano", padreId: null },
      ],
      { autor: "u1", ahora: AHORA, nuevoId: () => `editado-${crypto.randomUUID()}` },
    );
    if ("error" in editado) throw new Error(editado.error);

    const nuevo = armarModelo(soloIdea, editado.modelo, AHORA, () => `nuevo-${crypto.randomUUID()}`);
    // Los dos sitios de Pijao siguen. El de Génova ya no es del proyecto.
    expect(nuevo.sitios.map((s) => s.nombre)).toEqual(["Pijao", "IE La Esperanza"]);
    expect(nuevo.preparacion.productos[0]).toMatchObject({ id: producto.id, codigoDnp: "2201006", unidad: "Número", principal: true });
    expect(nuevo.preparacion.productos[0].indicadores.map((i) => i.nombre)).toEqual(["Sedes dotadas"]);
    expect(nuevo.preparacion.productos[0].actividades.map((a) => a.nombre)).toEqual(["Compra"]);
    // Lo que no sale de ninguna fuente no sigue.
    expect(nuevo.identificacion.causas.map((c) => c.texto)).toEqual(perfil.causas);
    expect(revisarReferencias(nuevo)).toEqual([]);
  });

  it("al volver a armar conserva los ítems de una actividad del cronograma", () => {
    const actividades = ["a1", "a2"].map((id) => ({ id, etapa: "ejecucion" as const, nombre: `Entrega ${id}`, responsable: "", inicio: 0, semanas: 2, componenteId: presupuesto.componentes[0].id, fuente: null }));
    const fuentes: FuentesArmado = { ...soloIdea, presupuesto: { presupuesto, cronograma: { actividades }, version: 1 } };
    const anterior = armarModelo(fuentes, null, AHORA, contador());
    anterior.preparacion.productos[0].actividades[1].partidaIds = ["p9"];
    const nuevas = armarModelo(fuentes, anterior, AHORA, () => `nuevo-${crypto.randomUUID()}`).preparacion.productos[0].actividades;
    expect(nuevas.map((a) => a.partidaIds)).toEqual([undefined, ["p9"]]);
  });

  it("al volver a armar conserva los ids y lo que una persona fijó", () => {
    const anterior = armarModelo(soloIdea, null, AHORA, contador());
    const confirmado: ModeloMga = {
      ...anterior,
      identificacion: {
        ...anterior.identificacion,
        poblacion: {
          ...anterior.identificacion.poblacion,
          objetivo: { valor: 400, respaldo: { tipo: "confirmado", por: "u1", cita: null }, actualizadoPor: "u1", actualizadoEn: AHORA.toISOString() },
        },
      },
    };
    const otraIdea = { ...perfil, causas: [...perfil.causas, "Aulas sin iluminación"] };
    const nuevo = armarModelo({ ...soloIdea, idea: { id: "idea-2", perfil: otraIdea } }, confirmado, AHORA, () => "nuevo");

    expect(nuevo.identificacion.causas.map((c) => c.id)).toEqual([...anterior.identificacion.causas.map((c) => c.id), "nuevo"]);
    expect(nuevo.sitios[0].id).toBe(anterior.sitios[0].id);
    expect(nuevo.preparacion.productos.map((p) => p.id)).toEqual(anterior.preparacion.productos.map((p) => p.id));
    expect(nuevo.identificacion.poblacion.objetivo.valor).toBe(400);
    // Tres causas y dos objetivos: ya no se deduce cuál atiende cuál, pero lo atado antes sigue atado.
    expect(nuevo.identificacion.objetivosEspecificos.map((o) => o.causaIds)).toEqual(anterior.identificacion.objetivosEspecificos.map((o) => o.causaIds));
    expect(nuevo.identificacion.objetivosEspecificos.map((o) => o.causaIds)).toEqual([[anterior.identificacion.causas[0].id], [anterior.identificacion.causas[1].id]]);
  });

  it("la población que citó Hugo cede ante la que una idea posterior contó con el alcance", () => {
    const anterior = armarModelo(soloIdea, null, AHORA, contador());
    const conCita = (cambio: Partial<ModeloMga["identificacion"]["poblacion"]["objetivo"]> = {}): ModeloMga => ({
      ...anterior,
      identificacion: {
        ...anterior.identificacion,
        poblacion: {
          ...anterior.identificacion.poblacion,
          objetivo: {
            valor: 30216,
            respaldo: { tipo: "con_fuente", cita: { documentoId: "d1", versionId: "v1", documento: "Técnico.docx", pagina: null, fragmento: "30.216 estudiantes" } },
            actualizadoPor: null,
            actualizadoEn: AHORA.toISOString(),
            ...cambio,
          },
        },
      },
    });
    const idea = (fuente: string, creadaEn: string) => ({ id: "idea-2", perfil: { ...perfil, poblacion: { descripcion: "", cantidad: 15407, fuente } }, creadaEn: new Date(creadaEn) });
    const poblacion = (modelo: ModeloMga, i: ReturnType<typeof idea>) => armarModelo({ ...soloIdea, idea: i }, modelo, AHORA, contador()).identificacion.poblacion.objetivo.valor;
    const delAlcance = idea("Alcance confirmado por el equipo y listados", "2026-12-19");

    expect(poblacion(conCita(), delAlcance)).toBe(15407);
    // Otra fuente, una persona o una cita posterior a la idea: se conserva.
    expect(poblacion(conCita(), idea("Técnico.docx", "2026-12-19"))).toBe(30216);
    expect(poblacion(conCita({ actualizadoPor: "u1" }), delAlcance)).toBe(30216);
    expect(poblacion(conCita({ actualizadoEn: "2026-12-20T00:00:00.000Z" }), delAlcance)).toBe(30216);
  });

  it("sin fuentes arma un modelo vacío y válido", () => {
    const modelo = armarModelo({ proyecto: { municipios: [] }, idea: null, formulacion: null, presupuesto: null }, null, AHORA, contador());
    expect(modelo.identificacion.causas).toEqual([]);
    expect(modelo.preparacion.productos).toEqual([]);
    expect(modeloMgaSchema.safeParse(modelo).success).toBe(true);
  });
});

describe("fuentesCambiaron", () => {
  it("detecta una formulación o un presupuesto más nuevos", () => {
    const base = { ideacionId: "i", formulacionId: null, presupuestoVersion: 2 };
    expect(fuentesCambiaron(base, { ...base })).toBe(false);
    expect(fuentesCambiaron(base, { ...base, formulacionId: "f" })).toBe(true);
    expect(fuentesCambiaron(base, { ...base, presupuestoVersion: 3 })).toBe(true);
  });
});

describe("instrumentoDe", () => {
  it("reconoce el instrumento por sus palabras", () => {
    expect(instrumentoDe("Plan de Desarrollo Departamental del Tolima")).toBe("departamental");
    expect(instrumentoDe("Plan de Acción Específico para la Recuperación tras la emergencia")).toBe("reconstruccion");
    expect(instrumentoDe("Plan Decenal de Educación")).toBe("sectorial");
  });
});

describe("sinCitas", () => {
  it("quita las referencias a fuentes del perfil y conserva los ids al volver a armar", () => {
    expect(sinCitas("con 42.897 estudiantes en 67 instituciones [2]")).toBe("con 42.897 estudiantes en 67 instituciones");
    expect(sinCitas("en 29 sedes [1, p. 74, Tabla 71; 2]")).toBe("en 29 sedes");
    expect(sinCitas("Ausencia de mobiliario en 66 sedes [1, 3]. Otra frase [12]")).toBe("Ausencia de mobiliario en 66 sedes. Otra frase");

    const conCitas = { ...soloIdea, idea: { id: "idea-1", perfil: { ...perfil, causas: perfil.causas.map((c) => `${c} [1]`) } } };
    const anterior = armarModelo(conCitas, null, AHORA, contador());
    // Un modelo armado antes con las referencias conserva sus ids.
    const viejo = { ...anterior, identificacion: { ...anterior.identificacion, causas: anterior.identificacion.causas.map((c) => ({ ...c, texto: `${c.texto} [1]` })) } };
    const nuevo = armarModelo(conCitas, viejo, AHORA, () => "nuevo");
    expect(nuevo.identificacion.causas.map((c) => c.texto)).toEqual(perfil.causas);
    expect(nuevo.identificacion.causas.map((c) => c.id)).toEqual(anterior.identificacion.causas.map((c) => c.id));
  });
});
