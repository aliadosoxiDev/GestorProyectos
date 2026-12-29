import { describe, expect, it } from "vitest";
import type { Dato, ModeloMga, Respaldo } from "@/db/schema/modelos-mga";
import type { PartidaPresupuesto, Presupuesto } from "@/db/schema/presupuestos";
import { contarAlcance, huellaAlcance, ponerMetasDelAlcance, type AlcanceModelo } from "./alcance-modelo";
import { armarModelo, fuentesCambiaron, fuentesDe, type FuentesArmado } from "./armado";
import { revisarCoherencia } from "./coherencia";
import { respaldoAlEditar } from "./respaldo";

const sede = (...componentes: [string, number | null][]) => ({ componentes: componentes.map(([nombre, cantidad]) => ({ nombre, cantidad })) });
const alcance: AlcanceModelo = { activos: [sede(["Portátiles", 10], ["Escritorio", 2]), sede(["Portátiles", 5]), sede(["Escritorio", 3]), sede()], confirmo: "u1" };
const EN = "2026-12-29T00:00:00.000Z";

const presupuesto = {
  componentes: [{ id: "c1", nombre: "Equipos", partidas: [{ id: "p", componenteAlcance: "Portátiles" } as PartidaPresupuesto] }],
  gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0, fuenteContingente: null,
} satisfies Presupuesto;
const fuentes: FuentesArmado = { proyecto: { municipios: ["Apía"] }, idea: null, formulacion: null, presupuesto: { version: 1, presupuesto, cronograma: null }, alcance };

const SIN: Respaldo = { tipo: "sin_respaldo", nota: null };
/** El modelo del presupuesto con un indicador, como lo deja Hugo. */
function modelo(nombre: string, valor: number | null, respaldo: Respaldo = SIN, metasPorVigencia: ModeloMga["programacion"]["metasPorVigencia"] = []): ModeloMga {
  const base = armarModelo(fuentes, null, new Date(EN));
  const meta: Dato<number> = { valor, respaldo, actualizadoPor: null, actualizadoEn: EN };
  return {
    ...base,
    preparacion: { ...base.preparacion, productos: base.preparacion.productos.map((p) => ({ ...p, indicadores: [{ id: "i1", codigoDnp: null, nombre, unidad: "Número", meta }] })) },
    programacion: { ...base.programacion, metasPorVigencia },
  };
}
const metaDe = (m: ModeloMga) => m.preparacion.productos[0].indicadores[0].meta;
const rearmar = (anterior: ModeloMga, con: AlcanceModelo | null = alcance) => armarModelo({ ...fuentes, alcance: con }, anterior, new Date(EN));

describe("contarAlcance", () => {
  it("cuenta sedes y unidades, y no da por cierto lo que falta", () => {
    expect(contarAlcance(alcance, { mide: "sedes", componentes: [] })).toBe(4);
    expect(contarAlcance(alcance, { mide: "sedes", componentes: ["portatiles", "Escritorio"] })).toBe(3);
    expect(contarAlcance(alcance, { mide: "unidades", componentes: ["Portátiles"] })).toBe(15);
    expect(contarAlcance(alcance, { mide: "unidades", componentes: ["Conectividad"] })).toBeNull();
    expect(contarAlcance({ ...alcance, activos: [sede(["Portátiles", null])] }, { mide: "unidades", componentes: ["Portátiles"] })).toBeNull();
  });
});

describe("metas del alcance al armar", () => {
  it("la meta de sedes cuenta las que reciben lo que costea el producto, y arrastra su única vigencia", () => {
    const r = rearmar(modelo("Sedes educativas dotadas", 9, SIN, [{ indicadorId: "i1", vigencia: 2027, meta: 9 }]));
    expect(metaDe(r)).toMatchObject({ valor: 2, respaldo: { tipo: "confirmado", por: "u1", alcance: { mide: "sedes", componentes: ["Portátiles"] } } });
    expect(r.programacion.metasPorVigencia[0].meta).toBe(2);
  });

  it("vuelve a contar la que salió del alcance y no toca la que fijó una persona", () => {
    const delAlcance: Respaldo = { tipo: "confirmado", por: "u1", cita: null, alcance: { mide: "unidades", componentes: ["Portátiles"] } };
    expect(metaDe(rearmar(modelo("Equipos entregados", 99, delAlcance))).valor).toBe(15);
    expect(metaDe(rearmar(modelo("Equipos entregados", 99, delAlcance), { ...alcance, activos: [sede(["Escritorio", 1])] })).respaldo.tipo).toBe("sin_respaldo");

    const deSara = modelo("Sedes educativas dotadas", 9, { tipo: "confirmado", por: "sara", cita: null });
    expect(metaDe(rearmar(deSara)).valor).toBe(9);
    const observadas = revisarCoherencia(deSara, { municipios: ["Apía"], presupuesto, alcance }).filter((o) => o.codigo === "meta_distinta_alcance");
    expect(observadas).toHaveLength(1);
    expect(observadas[0].detalle).toContain("tiene 2 sedes que reciben Portátiles");
  });

  it("no adivina: otro indicador o un producto que no está en el alcance se quedan igual", () => {
    expect(metaDe(rearmar(modelo("Docentes formados", 9))).valor).toBe(9);
    const sinRelacion = { ...presupuesto, componentes: [{ ...presupuesto.componentes[0], partidas: [] }] };
    expect(metaDe(ponerMetasDelAlcance(modelo("Sedes con conectividad", 9), alcance, sinRelacion, EN)).valor).toBe(9);
  });

  it("confirmarla en el panel no la suelta del alcance", () => {
    const meta = metaDe(rearmar(modelo("Sedes educativas dotadas", null)));
    expect(respaldoAlEditar(meta, 2, "sara")).toMatchObject({ por: "sara", alcance: { mide: "sedes" } });
    expect(respaldoAlEditar(meta, 3, "sara")).toEqual({ tipo: "confirmado", por: "sara", cita: null });
  });

  it("el modelo queda atrasado si cambian los conteos", () => {
    const otro = { ...alcance, activos: alcance.activos.slice(1) };
    expect(huellaAlcance(otro)).not.toBe(huellaAlcance(alcance));
    expect(fuentesCambiaron(fuentesDe(fuentes), fuentesDe({ ...fuentes, alcance: otro }))).toBe(true);
    expect(fuentesCambiaron(fuentesDe(fuentes), fuentesDe({ ...fuentes, alcance: { ...alcance, confirmo: "otra" } }))).toBe(false);
  });
});
