import { describe, expect, it } from "vitest";
import type { FuenteCifra, Presupuesto } from "@/db/schema";
import { alertasPresupuesto } from "./domain/alertas";
import { cifrasEstimadas, motivoPorEstimados } from "./domain/estimados";
import { vaciosDe } from "./domain/vacios";
import { conservarEstimados, estimadosDe } from "./conservar-estimados";
import { aplicarEdicion, cifraDe } from "./edicion";

const hugo: FuenteCifra = { origen: "calculado", referencia: "https://a.example", fecha: "2026-12-01" };
const estimado: FuenteCifra = { origen: "estimado", referencia: "SECOP, proceso parecido en Pereira", fecha: "2026-12-14" };
const expediente: FuenteCifra = { origen: "expediente", referencia: "Cotización.pdf, pág. 2", fecha: null };

const base: Presupuesto = {
  componentes: [
    {
      id: "c1",
      nombre: "Estudios y diseños",
      partidas: [
        { id: "p1", concepto: "Estudio de suelos", unidad: "Global", valorUnitario: null, aplicaIva: true, flete: 0, cantidad: 1, cantidadEstimada: false, fuentePrecio: null, fuenteCantidad: hugo },
        { id: "p2", concepto: "Levantamiento topográfico", unidad: "Sede", valorUnitario: 3_000_000, aplicaIva: true, flete: 0, cantidad: null, cantidadEstimada: false, fuentePrecio: hugo, fuenteCantidad: null },
      ],
    },
  ],
  gerencia: {
    integrantes: [{ id: "g1", rol: "Gerente", perfil: "Ingeniero civil", dedicacion: 1, valorMensual: null, meses: 6, fuente: hugo }],
    factorMultiplicador: null,
    logisticos: { concepto: "", valorUnitario: null, cantidad: null },
    porcentajeAdministracion: 0.1,
    porcentajeUtilidad: null,
    fuente: hugo,
  },
  interventoria: null,
  polizas: { valor: null, fuente: null },
  encargoFiduciario: null,
  porcentajeContingente: 0.05,
  fuenteContingente: hugo,
};

describe("vaciosDe", () => {
  it("lista las cifras vacías con una clave estable, sin las que ya tienen valor", () => {
    const vacios = vaciosDe(base);
    expect(vacios.map((v) => v.clave)).toEqual(["precio:p1", "cantidad:p2", "valor:gerencia:g1", "factor:gerencia", "polizas"]);
    expect(vacios[0]).toMatchObject({ destino: { campo: "partida_precio", partidaId: "p1" }, etiqueta: "precio de Estudio de suelos, en Estudios y diseños" });
  });

  it("la utilidad solo se pide en interventoría", () => {
    expect(vaciosDe(base).some((v) => v.clave.startsWith("utilidad"))).toBe(false);
  });
});

describe("cifras estimadas", () => {
  const conEstimado = aplicarEdicion(base, { campo: "partida_precio", partidaId: "p1", valor: 8_000_000 }, estimado)!;

  it("cifraDe lee el valor y la fuente de una cifra", () => {
    expect(cifraDe(conEstimado, { campo: "partida_precio", partidaId: "p1", valor: null })).toEqual({ valor: 8_000_000, fuente: estimado });
    expect(cifraDe(conEstimado, { campo: "partida_precio", partidaId: "otra", valor: null })).toBeNull();
  });

  it("se cuentan, dejan una alerta alta y bloquean seguir", () => {
    expect(cifrasEstimadas(conEstimado)).toEqual(["Precio de Estudio de suelos"]);
    const alerta = alertasPresupuesto({ presupuesto: conEstimado, cronograma: null, opcion: "fiducia", fase: "prefactibilidad", costoEstimado: null }).find(
      (a) => a.codigo === "cifras_estimadas",
    );
    expect(alerta?.severidad).toBe("alta");
    expect(motivoPorEstimados(conEstimado, "pasar a Formulación")).toContain("una cifra estimada");
    expect(motivoPorEstimados(base, "pasar a Formulación")).toBeNull();
  });

  it("guardar la cifra como del equipo la confirma", () => {
    const paula: FuenteCifra = { origen: "equipo", referencia: "Paula", fecha: "2026-12-15" };
    const confirmado = aplicarEdicion(conEstimado, { campo: "partida_precio", partidaId: "p1", valor: 8_000_000 }, paula)!;
    expect(cifrasEstimadas(confirmado)).toEqual([]);
  });
});

describe("conservarEstimados", () => {
  const anterior = aplicarEdicion(
    aplicarEdicion(base, { campo: "partida_precio", partidaId: "p1", valor: 8_000_000 }, estimado)!,
    { campo: "partida_cantidad", partidaId: "p2", valor: 12 },
    estimado,
  )!;

  it("lista los estimados como ediciones", () => {
    expect(estimadosDe(anterior).map((e) => e.edicion)).toEqual([
      { campo: "partida_precio", partidaId: "p1", valor: 8_000_000 },
      { campo: "partida_cantidad", partidaId: "p2", valor: 12 },
    ]);
  });

  it("un estimado se queda donde la nueva corrida dejó el vacío", () => {
    const resultado = conservarEstimados(anterior, base);
    expect(resultado.componentes[0].partidas[0]).toMatchObject({ valorUnitario: 8_000_000, fuentePrecio: estimado });
    expect(resultado.componentes[0].partidas[1]).toMatchObject({ cantidad: 12, fuenteCantidad: estimado });
  });

  it("si la nueva corrida trae la cifra con su fuente, esa manda", () => {
    const nuevo = aplicarEdicion(base, { campo: "partida_precio", partidaId: "p1", valor: 9_500_000 }, expediente)!;
    expect(conservarEstimados(anterior, nuevo).componentes[0].partidas[0]).toMatchObject({ valorUnitario: 9_500_000, fuentePrecio: expediente });
  });

  it("si la nueva corrida ya no tiene el ítem, el estimado se va", () => {
    const sinItem: Presupuesto = { ...base, componentes: [{ ...base.componentes[0], partidas: [base.componentes[0].partidas[1]] }] };
    expect(cifrasEstimadas(conservarEstimados(anterior, sinItem))).toEqual(["Cantidad de Levantamiento topográfico"]);
  });
});
