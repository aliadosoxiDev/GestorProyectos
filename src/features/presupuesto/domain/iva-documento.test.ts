import { describe, expect, it } from "vitest";
import type { Presupuesto } from "@/db/schema";
import { corregirIvaConDocumentos } from "./iva-documento";

const TEXTO = "ITEM 1 | $ 490.000.000\nITEM 2 | $ 1.100.000.000\nITEM 3 | $ 730.000.000\nSUB TOTAL OFERTA | $ 2.320.000.000\nIVA (19%) | $ 440.800.000\nVALOR TOTAL OFERTA | $ 2.760.800.000";
const DOC = [{ nombre: "Cotizaciones/Oferta.pdf", texto: TEXTO }];

const con = (valores: number[], referencia = "Cotizaciones/Oferta.pdf, página 18: valor calculado") =>
  ({
    componentes: [
      {
        id: "c", nombre: "Banco",
        partidas: valores.map((valorUnitario, i) => ({
          id: `p${i}`, concepto: `Equipo ${i}`, unidad: "Unidad", cantidad: 1, valorUnitario, aplicaIva: true, flete: 0, cantidadEstimada: false,
          fuentePrecio: { origen: "expediente", referencia, fecha: null }, fuenteCantidad: null,
        })),
      },
    ],
  }) as unknown as Presupuesto;
const valores = (p: Presupuesto) => p.componentes[0].partidas.map((x) => x.valorUnitario);

describe("corregirIvaConDocumentos", () => {
  it("devuelve el IVA descontado de más a precios que ya venían sin él", () => {
    const r = corregirIvaConDocumentos(con([411_764_706, 924_369_748, 613_445_378]), DOC);
    expect(valores(r.presupuesto)).toEqual([490_000_000, 1_100_000_000, 730_000_000]);
    expect(r.observaciones).toHaveLength(1);
    expect(r.presupuesto.componentes[0].partidas[0].fuentePrecio?.referencia).toBe("Cotizaciones/Oferta.pdf, página 18. El documento trae este precio sin IVA.");
  });

  it("descuenta el IVA a precios que lo traen", () => {
    expect(valores(corregirIvaConDocumentos(con([2_760_800_000]), DOC).presupuesto)).toEqual([2_320_000_000]);
  });

  it("no toca los que están bien, los de otro documento ni una oferta sin sus tres cifras", () => {
    for (const [p, textos] of [
      [con([490_000_000, 1_100_000_000, 730_000_000]), DOC],
      [con([411_764_706, 924_369_748, 613_445_378], "Otra.pdf"), DOC],
      [con([411_764_706]), [{ nombre: DOC[0].nombre, texto: "Retroexcavadora $ 490.000.000" }]],
    ] as const) {
      const r = corregirIvaConDocumentos(p, textos);
      expect(r.presupuesto).toBe(p);
      expect(r.observaciones).toEqual([]);
    }
  });

  it("con bienes con y sin IVA en la misma oferta deja el total de la fila y no le suma más", () => {
    const doc = [{ nombre: DOC[0].nombre, texto: "Q | IVA | SUB TOTAL | TOTAL\n378 | $ 16.843.945 | $ 2.430.622 | $ 19.274.567 | $ 7.285.786.312,00" }];
    for (const valor of [19_274_567, 16_843_945, 16_197_114.29]) {
      const r = corregirIvaConDocumentos(con([valor]), doc);
      expect(r.presupuesto.componentes[0].partidas[0]).toMatchObject({ valorUnitario: 19_274_567, aplicaIva: false });
      expect(r.observaciones).toHaveLength(1);
    }
  });

  it("revisa la oferta de cada proveedor aparte cuando un archivo trae varias, también si vino marcada sin IVA", () => {
    // Santa Rosa: Hugo descontó el IVA a Gecolsa, que ya venía sin él, y la marcó como si no pagara.
    const doc = [{ nombre: DOC[0].nombre, texto: `${TEXTO}\nSubtotal | 2,289,000,000.00\nIVA | 434,910,000.00\nTotal | 2,723,910,000.00` }];
    const p = con([917_647_059, 402_352_941, 603_529_412, 490_000_000, 1_100_000_000, 730_000_000]);
    p.componentes[0].partidas.forEach((x, i) => Object.assign(x, { proveedor: i < 3 ? "Gecolsa" : "ASR", aplicaIva: false }));
    const r = corregirIvaConDocumentos(p, doc);
    expect(valores(r.presupuesto)).toEqual([1_092_000_000, 478_800_000, 718_200_000, 490_000_000, 1_100_000_000, 730_000_000]);
    expect(r.presupuesto.componentes[0].partidas.every((x) => x.aplicaIva)).toBe(true);
    expect(r.observaciones).toHaveLength(2);
  });

  it("no le suma IVA a un precio que ya lo trae y va sin otro, ni a la obra con AIU", () => {
    const p = con([2_760_800_000]);
    p.componentes[0].partidas[0].aplicaIva = false;
    expect(corregirIvaConDocumentos(p, DOC).presupuesto).toBe(p);
    const obra = con([2_320_000_000]);
    Object.assign(obra.componentes[0].partidas[0], { aplicaIva: false, llevaAiu: true });
    expect(corregirIvaConDocumentos(obra, DOC).presupuesto).toBe(obra);
  });
});
