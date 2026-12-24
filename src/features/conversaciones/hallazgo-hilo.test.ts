import { describe, expect, it } from "vitest";
import { MAX_MENSAJE_ENCONTRADO, mensajeEncontrado } from "./hallazgo-hilo";

const ARCHIVO = "71b07766-9dfe-4a36-a4ed-6bcac71d2baf-simulador.xlsm";
const ENLACE = `[Descargar simulador.xlsm](/api/documentos-hugo/a190880b-ea1c-4181-a985-89af0077baca/${ARCHIVO})`;

describe("mensajeEncontrado", () => {
  it("trae el mensaje completo, con el aviso del final y el archivo que entregó", () => {
    const texto = `Simulador listo.${" Detalle.".repeat(200)}\n\nOjo: no hace parte de la ficha.\n\n${ENLACE}`;
    const { mensaje, archivos } = mensajeEncontrado(texto, "simulador");
    expect(mensaje).toContain("Ojo: no hace parte de la ficha.");
    expect(mensaje).not.toContain("/api/");
    expect(mensaje).toContain(`En este chat todavía no está: llama a entregarArchivo con ${ARCHIVO}`);
    expect(archivos).toEqual([ARCHIVO]);
  });

  it("recorta uno muy largo alrededor de lo buscado y conserva sus archivos", () => {
    const r = mensajeEncontrado(`${"a ".repeat(4000)}META RURAL ${"b ".repeat(4000)}${ENLACE}`, "meta rural");
    expect(r).toMatchObject({ recortado: true, archivos: [ARCHIVO] });
    expect(r.mensaje).toContain("META RURAL");
    expect(r.mensaje).toHaveLength(MAX_MENSAJE_ENCONTRADO);
  });

  it("sin la frase exacta, recorta donde se juntan más de sus palabras", () => {
    const texto = `simulador ${"a ".repeat(4000)}aulas de Apía en el simulador ${"b ".repeat(4000)}`;
    expect(mensajeEncontrado(texto, "simulador aulas Apia").mensaje).toContain("aulas de Apía en el simulador");
  });
});
