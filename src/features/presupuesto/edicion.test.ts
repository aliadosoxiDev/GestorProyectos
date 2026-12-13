import { describe, expect, it } from "vitest";
import type { FuenteCifra, Presupuesto } from "@/db/schema";
import { conservarEdicionesDelEquipo } from "@/features/presupuesto/domain/conservar-ediciones";
import { aplicarEdicion, edicionCifraSchema } from "./edicion";

const paula: FuenteCifra = { origen: "equipo", referencia: "Paula", fecha: "2026-12-12" };
const hugo: FuenteCifra = { origen: "calculado", referencia: "https://a.example", fecha: "2026-12-01" };

const presupuesto: Presupuesto = {
  componentes: [
    {
      id: "c1",
      nombre: "Dotación",
      partidas: [
        { id: "p1", concepto: "Portátil", unidad: "Unidad", valorUnitario: 1000, aplicaIva: true, flete: 0, cantidad: 10, cantidadEstimada: true, fuentePrecio: hugo, fuenteCantidad: hugo },
      ],
    },
  ],
  gerencia: {
    integrantes: [{ id: "g1", rol: "Gerente", perfil: "", dedicacion: 1, valorMensual: null, meses: 6, fuente: hugo }],
    factorMultiplicador: null,
    logisticos: { concepto: "", valorUnitario: null, cantidad: null },
    porcentajeAdministracion: null,
    porcentajeUtilidad: null,
    fuente: hugo,
  },
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0.1,
  fuenteContingente: hugo,
};

describe("aplicarEdicion", () => {
  it("cambia la cifra y la deja como del equipo", () => {
    const precio = aplicarEdicion(presupuesto, { campo: "partida_precio", partidaId: "p1", valor: 1200 }, paula)!;
    expect(precio.componentes[0].partidas[0]).toMatchObject({ valorUnitario: 1200, fuentePrecio: paula, fuenteCantidad: hugo });

    const cantidad = aplicarEdicion(presupuesto, { campo: "partida_cantidad", partidaId: "p1", valor: 12 }, paula)!;
    expect(cantidad.componentes[0].partidas[0]).toMatchObject({ cantidad: 12, cantidadEstimada: false, fuenteCantidad: paula });

    const factor = aplicarEdicion(presupuesto, { campo: "equipo_factor", equipo: "gerencia", valor: 2.1 }, paula)!;
    expect(factor.gerencia).toMatchObject({ factorMultiplicador: 2.1, fuente: paula });

    const fiducia = aplicarEdicion(presupuesto, { campo: "fiducia_valor", valor: 5_000_000 }, paula)!;
    expect(fiducia.encargoFiduciario).toEqual({ valorMensual: 5_000_000, meses: null, fuente: paula });
  });

  it("devuelve null si lo que se edita ya no está", () => {
    expect(aplicarEdicion(presupuesto, { campo: "partida_precio", partidaId: "otra", valor: 1 }, paula)).toBeNull();
    expect(aplicarEdicion(presupuesto, { campo: "integrante_valor", equipo: "interventoria", integranteId: "g1", valor: 1 }, paula)).toBeNull();
  });

  it("lo que edita el equipo sobrevive a volver a armar", () => {
    const editado = aplicarEdicion(presupuesto, { campo: "integrante_valor", equipo: "gerencia", integranteId: "g1", valor: 9_000_000 }, paula)!;
    const deHugo = aplicarEdicion(presupuesto, { campo: "contingente", valor: 0.05 }, paula)!;
    const nuevo = { ...presupuesto, porcentajeContingente: 0.1, fuenteContingente: hugo };
    expect(conservarEdicionesDelEquipo(editado, nuevo).gerencia?.integrantes[0].valorMensual).toBe(9_000_000);
    expect(conservarEdicionesDelEquipo(deHugo, nuevo).porcentajeContingente).toBe(0.05);
  });

  it("cambiar el IVA deja el precio como del equipo", () => {
    const r = aplicarEdicion(presupuesto, { campo: "partida_iva", partidaId: "p1", aplicaIva: false }, paula)!;
    expect(r.componentes[0].partidas[0]).toMatchObject({ aplicaIva: false, valorUnitario: 1000, fuentePrecio: paula });
  });

  it("un ítem que agrega el equipo se queda al volver a armar, y uno que quita no vuelve", () => {
    const agregado = aplicarEdicion(presupuesto, { campo: "agregar_partida", componenteId: "c1", concepto: "Cargador", unidad: "Unidad" }, paula, () => "nuevo")!;
    expect(agregado.componentes[0].partidas.map((p) => p.id)).toEqual(["p1", "nuevo"]);

    const quitado = aplicarEdicion(agregado, { campo: "quitar_partida", partidaId: "p1" }, paula)!;
    expect(quitado.quitadas).toEqual([{ id: "p1", concepto: "Portátil", componenteId: "c1" }]);

    // Hugo vuelve a proponer el portátil, aun con otro id y otras mayúsculas, y no propone el cargador.
    const deHugo: Presupuesto = {
      ...presupuesto,
      componentes: [{ ...presupuesto.componentes[0], partidas: [{ ...presupuesto.componentes[0].partidas[0], id: "otro", concepto: "portátil " }] }],
    };
    const r = conservarEdicionesDelEquipo(quitado, deHugo);
    expect(r.componentes[0].partidas.map((p) => p.concepto)).toEqual(["Cargador"]);
    expect(r.quitadas).toEqual(quitado.quitadas);

    // Si el equipo lo vuelve a agregar, ya no cuenta como quitado.
    const otraVez = aplicarEdicion(quitado, { campo: "agregar_partida", componenteId: "c1", concepto: "Portátil", unidad: "Unidad" }, paula, () => "p2")!;
    expect(otraVez.quitadas).toEqual([]);

    // También si lo escribe con otros espacios: la comparación es la misma que al volver a armar.
    const conEspacios = aplicarEdicion(quitado, { campo: "agregar_partida", componenteId: "c1", concepto: "Portátil  ", unidad: "Unidad" }, paula, () => "p3")!;
    expect(conservarEdicionesDelEquipo(conEspacios, deHugo).componentes[0].partidas.map((p) => p.id)).toContain("p3");
  });

  it("el esquema rechaza porcentajes en escala de 100 y valores negativos", () => {
    expect(edicionCifraSchema.safeParse({ campo: "contingente", valor: 8 }).success).toBe(false);
    expect(edicionCifraSchema.safeParse({ campo: "partida_precio", partidaId: "p1", valor: -1 }).success).toBe(false);
    expect(edicionCifraSchema.safeParse({ campo: "partida_precio", partidaId: "p1", valor: null }).success).toBe(true);
  });
});
