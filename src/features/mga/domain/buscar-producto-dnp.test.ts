import { describe, expect, it } from "vitest";
import { buscarProductos, type ProductoBuscable } from "./buscar-producto-dnp";

const producto = (codigo: string, nombre: string, descripcion = "", cambios: Partial<ProductoBuscable> = {}): ProductoBuscable => ({
  codigo, nombre, descripcion, programa: "", medidoA: "Número", sector: "", territorial: true, indicadores: [], ...cambios,
});

const CATALOGO = [
  producto("1502157", "Servicio de atención a emergencias y desastres", "", { territorial: false }),
  producto("1709114", "Bancos de maquinaria y equipos para la producción agropecuaria dotado"),
  producto("2402006", "Vía secundaria mejorada"),
  producto("2402125", "Banco de maquinaria dotado", "Maquinaria y equipos requeridos para las intervenciones viales"),
  producto("4503004", "Servicio de atención a emergencias y desastres", "Adquisición de equipos de atención de desastres"),
];
const codigos = (consulta: string) => buscarProductos(CATALOGO, consulta, 5).map((p) => p.codigo);

describe("buscarProductos", () => {
  it("encuentra con palabras que no están juntas ni todas en el nombre", () => {
    expect(codigos("dotación de maquinaria amarilla para vías")[0]).toBe("2402125");
    expect(codigos("mejoramiento de vías secundarias")[0]).toBe("2402006");
  });

  it("pone primero el que usa una entidad territorial", () => {
    expect(codigos("atencion de emergencias").slice(0, 2)).toEqual(["4503004", "1502157"]);
  });

  it("busca por el comienzo del código y no inventa coincidencias", () => {
    expect(codigos("2402")).toEqual(["2402006", "2402125"]);
    expect(codigos("acueducto")).toEqual([]);
    expect(codigos("a")).toEqual([]);
  });
});
