import { describe, expect, it } from "vitest";
import type { DocumentoTecnico } from "@/db/schema";
import { huellaDocumento } from "./huella-documento";

const documento = (texto: string) =>
  ({ capitulos: [{ id: "problema", bloques: [{ tipo: "parrafo", texto }], apartados: [] }], vacios: [] }) as unknown as DocumentoTecnico;

describe("huellaDocumento", () => {
  it("no depende del orden de las claves", () => {
    const reordenado = { vacios: [], capitulos: [{ apartados: [], bloques: [{ texto: "Aulas", tipo: "parrafo" }], id: "problema" }] } as unknown as DocumentoTecnico;
    expect(huellaDocumento(reordenado)).toBe(huellaDocumento(documento("Aulas")));
  });

  it("cambia con el contenido", () => {
    expect(huellaDocumento(documento("Aulas"))).not.toBe(huellaDocumento(documento("Aulas nuevas")));
  });
});
