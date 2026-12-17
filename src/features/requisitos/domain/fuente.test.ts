import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bloquesDeTexto } from "@/lib/bloques-de-texto";
import { numeralDeRequisito } from "./fuente";

const RAIZ = path.resolve(import.meta.dirname, "../../../..");
const texto = (id: string) => readFileSync(path.join(RAIZ, `contenido/referencia/textos/${id}.md`), "utf8");

describe("numeralDeRequisito", () => {
  const anexo5 = bloquesDeTexto(texto("anexo-5-oxi-r-lista-habilitantes-prefactibilidad"));
  const anexo10 = bloquesDeTexto(texto("anexo-10-lista-habilitantes-factibilidad"));

  it("enlaza el código con el numeral del mismo número", () => {
    expect(numeralDeRequisito("OXIRP-01", anexo5)).toBe("1");
    expect(numeralDeRequisito("ORD-11", anexo10)).toBe("11");
  });

  it("usa el numeral con letra cuando la lista lo tiene", () => {
    expect(numeralDeRequisito("ORD-02A", anexo10)).toBe("2a");
  });

  it("lleva la letra al literal del numeral cuando no hay numeral con letra", () => {
    expect(numeralDeRequisito("OXIRP-10B", anexo5)).toBe("10");
  });

  it("no enlaza lo que no figura en la lista", () => {
    expect(numeralDeRequisito("OXIRP-04A", anexo5)).toBeNull();
    expect(numeralDeRequisito("OXIRP-11", anexo5)).toBeNull();
    expect(numeralDeRequisito("SIN-CODIGO", anexo5)).toBeNull();
  });
});
