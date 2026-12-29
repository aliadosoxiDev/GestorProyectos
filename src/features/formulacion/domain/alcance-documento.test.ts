import { describe, expect, it } from "vitest";
import type { BloqueDocumento, DocumentoTecnico } from "@/db/schema";
import type { AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { revisarAlcanceDocumento } from "./alcance-documento";

const alcance: AlcanceConfirmado = {
  texto: "",
  sedes: 161,
  componentes: [
    { nombre: "Escritorio", activos: 34, cantidad: 1517, sinCantidad: 0, porConfirmar: 0 },
    { nombre: "Conectividad", activos: 90, cantidad: 90, sinCantidad: 0, porConfirmar: 3 },
  ],
  municipios: ["Apía", "Belén de Umbría"],
  municipiosQueSalieron: ["Balboa", "Belén"],
};
const parrafo = (texto: string): BloqueDocumento => ({ tipo: "parrafo", texto });
const tabla = (...filas: string[][]): BloqueDocumento => ({ tipo: "tabla", titulo: "Sedes", columnas: ["Municipio", "Sedes"], filas, fuente: "Elaboración propia" });
const documento = (capitulos: [string, BloqueDocumento[]][], nombreCorto = "Dotación TIC"): DocumentoTecnico => ({
  nombreCorto,
  duracionMeses: 12,
  arbolProblemas: null,
  arbolObjetivos: null,
  vacios: [],
  capitulos: capitulos.map(([id, bloques]) => ({ id, bloques, apartados: [] })),
});
const TOTALES = parrafo("Son 161 sedes y 1.517 equipos.");

describe("revisarAlcanceDocumento", () => {
  it("no observa un documento con los totales, aunque la prosa cuente qué salió", () => {
    expect(revisarAlcanceDocumento(documento([["alternativa", [TOTALES]], ["diagnostico", [parrafo("Balboa salió porque ya estaba dotado."), tabla(["Apía", "20"])]]]), alcance)).toEqual([]);
    expect(revisarAlcanceDocumento(documento([]), null)).toEqual([]);
  });

  it("dice qué totales confirmados faltan, sin exigir los que están por confirmar ni confundirlos con otra cifra", () => {
    const [falta, ...mas] = revisarAlcanceDocumento(documento([["alternativa", [parrafo("Son 11.517 estudiantes, 1.517,5 metros y 161 sedes.")]]]), alcance);
    expect(mas).toEqual([]);
    expect(falta).toMatchObject({ capitulo: "alternativa", severidad: "media" });
    expect(falta.detalle).toContain("1517 de Escritorio.");
  });

  it("observa los municipios que salieron en los objetivos y con fila en una tabla, cada uno en su capítulo", () => {
    const obs = revisarAlcanceDocumento(documento([["alternativa", [TOTALES]], ["objetivos", [parrafo("Dotar las sedes de Apía, BALBOA y Belén de Umbría.")]], ["poblacion", [tabla(["Balboa", "15"], ["Belén de Umbría", "9"])]]]), alcance);
    expect(obs.map((o) => [o.capitulo, /: (.+)\.$/.exec(o.detalle)?.[1]])).toEqual([["objetivos", "Balboa"], ["poblacion", "Balboa"]]);
  });
});
