import { describe, expect, it } from "vitest";
import type { BloqueDocumento } from "@/db/schema";
import { revisarPorConfirmar } from "./por-confirmar";
import type { SalidaGrupo } from "../schemas";

const parrafo = (texto: string): BloqueDocumento => ({ tipo: "parrafo", texto });
const salida = (vacios: string[], ...capitulos: [string, BloqueDocumento[]][]): SalidaGrupo => ({
  vacios,
  capitulos: capitulos.map(([id, bloques]) => ({ id, bloques, apartados: [] })),
});

describe("revisarPorConfirmar", () => {
  it("observa el grupo que deja datos por confirmar sin declarar vacíos", () => {
    const obs = revisarPorConfirmar({
      solucion: salida(
        [],
        ["presupuesto", [{ tipo: "tabla", titulo: "Costos", columnas: ["Ítem", "Valor"], filas: [["Obra", "Por confirmar"]], fuente: "Elaboración propia" }]],
        ["cadena", [parrafo("La meta es por confirmar y el indicador por confirmar.")]],
      ),
    });
    expect(obs).toHaveLength(1);
    expect(obs[0]).toMatchObject({ capitulo: "presupuesto", severidad: "media" });
    expect(obs[0].detalle).toContain("3 datos por confirmar en Presupuesto general del proyecto, Cadena de valor");
  });

  it("encuentra el por confirmar también en los apartados", () => {
    const obs = revisarPorConfirmar({
      gestion: {
        vacios: [],
        capitulos: [{ id: "riesgos", bloques: [], apartados: [{ nivel: 2, titulo: "Riesgos", bloques: [parrafo("Valor por confirmar.")] }] }],
      },
    });
    expect(obs[0].detalle).toContain("un dato por confirmar");
  });

  it("no observa si el grupo declaró vacíos o no deja nada por confirmar", () => {
    expect(
      revisarPorConfirmar({
        solucion: salida(["Valor de la obra, lo da la entidad"], ["presupuesto", [parrafo("Valor por confirmar.")]]),
        gestion: salida([], ["riesgos", [parrafo("Todo con fuente.")]]),
      }),
    ).toEqual([]);
  });
});
