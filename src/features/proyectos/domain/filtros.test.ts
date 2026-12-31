import { describe, expect, it } from "vitest";
import { pendienteDelEquipo } from "./accesos-carpeta";
import { resolverActividadHugo, resolverEsperaHugo } from "./actividad-hugo";
import { coincideBusqueda, coincideFiltro, ordenarPorAtencion } from "./filtros";

const sinPlazo = { modalidad: null, opcion: null, fase: null, radicadoEn: null };
const ideacion = (estado: "trabajando" | "esperando_respuesta" | "por_revisar") => {
  const actividadHugo = { etapa: "ideacion" as const, estado };
  return { ...sinPlazo, estado: "ideacion" as const, actividadHugo, esperaHugo: estado === "trabajando" ? null : actividadHugo };
};
const radicado = (radicadoEn: Date) => ({
  modalidad: "oxi_reconstruccion" as const,
  opcion: "fiducia" as const,
  fase: "factibilidad" as const,
  estado: "radicado" as const,
  radicadoEn,
  actividadHugo: null,
  esperaHugo: null,
});
const quieto = { ...sinPlazo, estado: "ideacion" as const, actividadHugo: null, esperaHugo: null };

describe("coincideFiltro", () => {
  it("espera al equipo lo que hay que revisar y lo que hay que responder", () => {
    expect(coincideFiltro({ ...sinPlazo, estado: "en_revision", actividadHugo: null, esperaHugo: null }, "esperan")).toBe(true);
    expect(coincideFiltro(ideacion("por_revisar"), "esperan")).toBe(true);
    expect(coincideFiltro(ideacion("esperando_respuesta"), "esperan")).toBe(true);
  });

  it("lo que Hugo trabaja tiene su propio filtro", () => {
    expect(coincideFiltro(ideacion("trabajando"), "esperan")).toBe(false);
    expect(coincideFiltro(ideacion("trabajando"), "hugo")).toBe(true);
    expect(coincideFiltro(ideacion("por_revisar"), "hugo")).toBe(false);
    expect(coincideFiltro(quieto, "esperan")).toBe(false);
    expect(coincideFiltro(quieto, "hugo")).toBe(false);
  });

  it("una evaluación por revisar sigue esperando al equipo aunque Hugo trabaje en otra cosa", () => {
    const proyecto = { ...sinPlazo, estado: "en_revision" as const, actividadHugo: { etapa: "presupuesto" as const, estado: "trabajando" as const }, esperaHugo: null };
    expect(coincideFiltro(proyecto, "esperan")).toBe(true);
    expect(coincideFiltro(proyecto, "hugo")).toBe(true);
  });
});

it("un documento por revisar sigue en los dos filtros mientras Hugo trabaja en otra cosa", () => {
  const trabajo = {
    estadoProyecto: "en_formulacion" as const,
    ideacion: null,
    evaluacion: null,
    formulacion: "esperando_revision" as const,
    llenandoFormatos: false,
    preparandoCertificados: false,
    redactandoCertificados: true,
    armandoPresupuesto: false,
  };
  const proyecto = {
    ...sinPlazo,
    estado: "en_formulacion" as const,
    actividadHugo: resolverActividadHugo(trabajo),
    esperaHugo: resolverEsperaHugo(trabajo),
  };
  expect(coincideFiltro(proyecto, "esperan")).toBe(true);
  expect(coincideFiltro(proyecto, "hugo")).toBe(true);
  expect(pendienteDelEquipo(proyecto)?.etiqueta).toBe("Revisar documento");
});

it("vencidos deja solo los radicados que pasaron su fecha máxima", () => {
  expect(coincideFiltro(radicado(new Date("2026-01-05")), "vencidos")).toBe(true);
  expect(coincideFiltro(radicado(new Date()), "vencidos")).toBe(false);
  expect(coincideFiltro({ ...radicado(new Date("2026-01-05")), estado: "aprobado" }, "vencidos")).toBe(false);
  expect(coincideFiltro(quieto, "vencidos")).toBe(false);
});

describe("ordenarPorAtencion", () => {
  it("va de lo que espera al equipo a lo demás, pasando por los plazos vencidos y lo que Hugo trabaja", () => {
    const lista = [
      { id: "a", ...quieto },
      { id: "b", ...ideacion("trabajando") },
      { id: "c", ...ideacion("por_revisar") },
      { id: "d", ...quieto },
      { id: "e", ...ideacion("esperando_respuesta") },
      { id: "f", ...radicado(new Date()) },
      { id: "g", ...radicado(new Date("2026-01-05")) },
    ];
    expect(ordenarPorAtencion(lista).map((p) => p.id)).toEqual(["c", "e", "g", "b", "a", "d", "f"]);
  });
});

describe("coincideBusqueda", () => {
  const proyecto = {
    nombre: "Mejoramiento de la vía terciaria",
    nombreCorto: null,
    bpin: "2026003170042",
    idMga: null,
    entidad: "Alcaldía de Calarcá",
    departamento: "Quindío",
    municipios: ["Calarcá"],
    otrosTerritorios: [{ departamento: "Tolima", municipios: ["Ibagué"], entidad: "Gobernación del Tolima" }],
  };

  it("encuentra por nombre, código, entidad y cualquier territorio, sin tildes", () => {
    for (const consulta of ["via terciaria", "0317", "alcaldia", "CALARCA", "ibague", ""]) {
      expect(coincideBusqueda(proyecto, consulta)).toBe(true);
    }
  });

  it("combina palabras de datos distintos y exige que estén todas", () => {
    expect(coincideBusqueda(proyecto, "tolima vía")).toBe(true);
    expect(coincideBusqueda(proyecto, "vía caldas")).toBe(false);
  });
});
