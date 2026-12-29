import { describe, expect, it } from "vitest";
import type { ActivoAlcance, CambioAlcance, FuenteCifra, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { alcanceParaPresupuesto, bienDePropuesta, cantidadesDistintas, observacionesDelAlcance, ponerCantidadesDelAlcance } from "./alcance-presupuesto";
import { conservarEdicionesDelEquipo } from "./conservar-ediciones";
import { aplicarEdicion } from "./edicion";

const sede = (codigo: string, municipio: string, componentes: ActivoAlcance["componentes"]): ActivoAlcance => ({ codigo, nombre: `Sede ${codigo}`, municipio, grupo: null, componentes, concepto: null, soporte: null });
const portatiles = (cantidad: number | null, porConfirmar?: true) => ({ nombre: "Computadores portátiles", cantidad, ...(porConfirmar && { porConfirmar }) });
const activos = [sede("1", "Apía", [portatiles(400)]), sede("2", "Guática", [portatiles(249), { nombre: "Computadores de escritorio", cantidad: 30 }])];

const cambio = (en: string, diferencia: Partial<CambioAlcance["diferencia"]>): Pick<CambioAlcance, "estado" | "diferencia" | "resueltoEn"> => ({
  estado: "confirmado",
  resueltoEn: new Date(en),
  diferencia: { entran: [], salen: [], cambian: [], municipios: null, ...diferencia },
});
const alcance = alcanceParaPresupuesto(activos, [cambio("2026-12-20T15:00:00Z", { entran: activos })])!;

const documento: FuenteCifra = { origen: "expediente", referencia: "Estudio.pdf", fecha: null };
const partida = (datos: Partial<PartidaPresupuesto>): PartidaPresupuesto => ({
  id: "p1",
  concepto: "Portátil",
  unidad: "Unidad",
  valorUnitario: 1000,
  aplicaIva: true,
  flete: 0,
  cantidad: 750,
  cantidadEstimada: false,
  fuentePrecio: documento,
  fuenteCantidad: documento,
  componenteAlcance: "Computadores portátiles",
  ...datos,
});
const presupuesto = (...partidas: PartidaPresupuesto[]): Presupuesto => ({
  componentes: [{ id: "c1", nombre: "Dotación", partidas }],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0,
  fuenteContingente: null,
});
const poner = (...partidas: PartidaPresupuesto[]) => ponerCantidadesDelAlcance(presupuesto(...partidas).componentes, alcance)[0].partidas;

describe("cantidades del alcance", () => {
  it("si Hugo escribe otro nombre, reconoce el bien por el concepto y solo si no hay duda", () => {
    const bien = (nombre: string | null, concepto: string) => bienDePropuesta(alcance, nombre, concepto)?.nombre;
    expect(bien("computadores  PORTÁTILES", "Equipo")).toBe("Computadores portátiles");
    expect(bien("Infraestructura educativa dotada", "Computador de escritorio con monitor")).toBe("Computadores de escritorio");
    expect(bien("Infraestructura educativa dotada", "Mueble de carga para portátiles")).toBeUndefined();
    expect(bien("Dotación", "Garantía de computador portátil y computador de escritorio")).toBeUndefined();
    expect(bien(null, "Computador portátil")).toBeUndefined();
  });

  it("pone el total y el reparto por municipio, sin quedar estimada", () => {
    expect(poner(partida({ cantidadEstimada: true }))[0]).toMatchObject({
      cantidad: 649,
      cantidadEstimada: false,
      porMunicipio: [{ municipio: "Apía", cantidad: 400 }, { municipio: "Guática", cantidad: 249 }],
      fuenteCantidad: { origen: "alcance", referencia: "Computadores portátiles en 2 sedes o activos", fecha: "2026-12-20" },
    });
  });

  it("no toca un ítem que no es del alcance", () => {
    const conectividad = partida({ componenteAlcance: undefined, concepto: "Conectividad" });
    expect(poner(conectividad)).toEqual([conectividad]);
  });

  it("respeta la división entre varios ítems si suma el total, y repite el total en lo que acompaña a cada unidad", () => {
    expect(poner(partida({ cantidad: 49 }), partida({ id: "p2", cantidad: 600 })).map((p) => [p.cantidad, p.fuenteCantidad?.origen, p.porMunicipio])).toEqual([[49, "alcance", undefined], [600, "alcance", undefined]]);
    expect(poner(partida({}), partida({ id: "p2", concepto: "Garantía" })).map((p) => p.cantidad)).toEqual([649, 649]);
  });

  it("si la división no suma el total, no duplica unidades y lo avisa", () => {
    const dudosas = [partida({ cantidad: 50 }), partida({ id: "p2", cantidad: 700 })];
    expect(poner(...dudosas)).toEqual(dudosas);
    expect(cantidadesDistintas(presupuesto(...dudosas), alcance)[0].partidas).toHaveLength(2);
  });

  it("sin cantidad en alguna sede no pone un total incompleto, y lo por confirmar queda estimado", () => {
    const incompleto = alcanceParaPresupuesto([sede("1", "Apía", [portatiles(400)]), sede("2", "Guática", [portatiles(null)])], [])!;
    expect(ponerCantidadesDelAlcance(presupuesto(partida({})).componentes, incompleto)[0].partidas[0].cantidad).toBe(750);
    expect(observacionesDelAlcance(presupuesto(partida({})), incompleto)[0]).toContain("Computadores portátiles");
    const dudoso = alcanceParaPresupuesto([sede("1", "Apía", [portatiles(400, true)])], [])!;
    expect(ponerCantidadesDelAlcance(presupuesto(partida({})).componentes, dudoso)[0].partidas[0]).toMatchObject({ cantidad: 400, cantidadEstimada: true });
  });

  it("dice qué componentes del alcance no tienen ítem", () => {
    expect(observacionesDelAlcance(presupuesto(partida({})), alcance)[0]).toContain("Computadores de escritorio");
  });

  it("la fecha es la del último cambio que toca el componente", () => {
    const deEscritorio = cambio("2026-12-26T15:00:00Z", { entran: [sede("3", "Apía", [{ nombre: "Computadores de escritorio", cantidad: 5 }])] });
    const visita = cambio("2026-12-27T15:00:00Z", { cambian: [{ codigo: "1", nombre: "", municipio: "", campos: [{ campo: "Concepto", antes: null, despues: "Habitable" }], queda: activos[0] }] });
    const r = alcanceParaPresupuesto(activos, [visita, deEscritorio, cambio("2026-12-20T15:00:00Z", { entran: activos })])!;
    expect(r.componentes.map((c) => [c.nombre, c.cambioEn])).toEqual([
      ["Computadores de escritorio", "2026-12-26T15:00:00.000Z"],
      ["Computadores portátiles", "2026-12-20T15:00:00.000Z"],
    ]);
  });
});

describe("la cantidad que puso el equipo", () => {
  const paula = (datos: Partial<FuenteCifra>): FuenteCifra => ({ origen: "equipo", referencia: "Paula", fecha: "2026-12-19", ...datos });
  const rearmar = (anterior: PartidaPresupuesto, ...nuevas: PartidaPresupuesto[]) => conservarEdicionesDelEquipo(presupuesto(anterior), presupuesto(...poner(...nuevas)), alcance).componentes[0].partidas[0];

  it("cede ante un cambio posterior del alcance, queda al lado y se puede recuperar", () => {
    const suya = partida({ cantidad: 694, fuenteCantidad: paula({}) });
    const r = rearmar(suya, partida({}));
    expect(r).toMatchObject({ cantidad: 649, fuenteCantidad: { origen: "alcance" }, cantidadDesplazada: { cantidad: 694, fuente: { referencia: "Paula" } } });
    // Sigue al lado si Hugo vuelve a armar.
    expect(rearmar(r, partida({})).cantidadDesplazada?.cantidad).toBe(694);

    const hoy = paula({ referencia: "Sara", fecha: "2026-12-21", en: "2026-12-21T10:00:00Z" });
    const [recuperada] = aplicarEdicion(presupuesto(r), { campo: "recuperar_cantidad", partidaId: "p1" }, hoy)!.componentes[0].partidas;
    expect(recuperada).toMatchObject({ cantidad: 694, fuenteCantidad: hoy });
    expect(recuperada.cantidadDesplazada).toBeUndefined();
    expect(rearmar(recuperada, partida({})).cantidad).toBe(694);
  });

  it("se respeta si es posterior, y el mismo día decide la hora", () => {
    const con = (datos: Partial<FuenteCifra>) => rearmar(partida({ cantidad: 694, fuenteCantidad: paula(datos) }), partida({})).cantidad;
    expect(con({ fecha: "2026-12-21" })).toBe(694);
    expect(con({ fecha: "2026-12-20" })).toBe(694);
    expect(con({ fecha: "2026-12-20", en: "2026-12-20T14:00:00Z" })).toBe(649);
    expect(con({ fecha: "2026-12-20", en: "2026-12-20T16:00:00Z" })).toBe(694);
  });

  it("no cede fuera del alcance ni toca el precio que puso el equipo", () => {
    const suya = { cantidad: 694, valorUnitario: 1200, fuenteCantidad: paula({}), fuentePrecio: paula({}) };
    expect(rearmar(partida({ ...suya, componenteAlcance: undefined }), partida({ componenteAlcance: undefined }))).toMatchObject({ cantidad: 694, valorUnitario: 1200 });
    expect(rearmar(partida(suya), partida({}))).toMatchObject({ cantidad: 649, valorUnitario: 1200 });
  });

  it("cede también en un ítem que Hugo ya no propone", () => {
    expect(rearmar(partida({ cantidad: 694, fuenteCantidad: paula({}) }))).toMatchObject({ cantidad: 649, cantidadDesplazada: { cantidad: 694 } });
  });

  it("un reparto por sitios que ya no suma se guarda con la cantidad y vuelve con ella", () => {
    const distribucion = [{ sitioId: "s1", cantidad: 694 }];
    const r = rearmar(partida({ cantidad: 694, distribucion, fuenteCantidad: paula({}) }), partida({}));
    expect(r.distribucion).toBeUndefined();
    expect(aplicarEdicion(presupuesto(r), { campo: "recuperar_cantidad", partidaId: "p1" }, paula({}))!.componentes[0].partidas[0].distribucion).toEqual(distribucion);
  });
});
