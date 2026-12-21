import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import catalogos from "../../../../contenido/catalogos-rpc-mga.json";
import { enlacesDnp } from "../domain/fuentes";
import { prepararCatalogo } from "./catalogos-dnp";

const base = "https&#58;//colaboracion.dnp.gov.co/CDT/catalogos/";
const productos = `<a href="${base}catalogo_de_productos.xlsx">Productos</a>`;
const complementarios = `<a href="${base}Catalogos_complementarios_MGA_Web.xlsx?Web=1">MGA Web</a>`;

function excel() {
  const libro = XLSX.utils.book_new();
  for (const [datos, columnas] of [
    [catalogos.insumos, ["Insumo", "RPC"]],
    [catalogos.ingresosYBeneficios, ["Bien", "RPC"]],
    [catalogos.depreciacion, ["Activo ", "vida útil ", "RPC"]],
  ] as const) {
    const filas = datos.registros.map((r) => "vidaUtilAnios" in r ? [r.nombre, r.vidaUtilAnios, r.rpc] : [r.nombre, String(r.rpc)]);
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([[datos.hoja], columnas.slice(), ...filas]), datos.hoja);
  }
  return libro;
}

function leer(libro: XLSX.WorkBook, sha = catalogos.sha256) {
  const bytes = XLSX.write(libro, { type: "buffer", bookType: "xlsx" });
  return prepararCatalogo("dnp-complementarios", catalogos.archivo, bytes, sha, new Date("2026-12-22T02:00:00Z"));
}

describe("catálogos del DNP en la biblioteca", () => {
  it("deduplica enlaces y descarga el Excel sin el visor de SharePoint", () => {
    const links = enlacesDnp(productos + productos + complementarios);
    expect(links).toHaveLength(2);
    expect(links[1].url).toBe("https://colaboracion.dnp.gov.co/CDT/catalogos/Catalogos_complementarios_MGA_Web.xlsx");
  });

  it("protege la versión anterior si falta un enlace oficial", () => {
    expect(() => enlacesDnp(productos + complementarios.replace("colaboracion.dnp.gov.co", "otro.example"))).toThrow("no enlaza");
  });

  it("conserva las filas, los ceros y el código del piloto inicial", () => {
    expect(leer(excel()).catalogo.parametros).toMatchObject({ codigo: "mga-general-803a20b8", catalogos, vigenteDesde: "2026-12-19" });
  });

  it("crea una versión distinta desde el día de detección en Colombia", () => {
    expect(leer(excel(), "a".repeat(64)).catalogo.parametros).toMatchObject({ codigo: "mga-general-aaaaaaaa", vigenteDesde: "2026-12-21" });
  });

  it("rechaza hojas incompletas y factores vacíos", () => {
    const libro = excel();
    delete libro.Sheets["Depreciación"].C3;
    expect(() => leer(libro)).toThrow("Valor inválido");
    delete libro.Sheets["Ingresos y beneficios"];
    libro.SheetNames = libro.SheetNames.filter((nombre) => nombre !== "Ingresos y beneficios");
    expect(() => leer(libro)).toThrow("Falta la hoja");
  });
});
