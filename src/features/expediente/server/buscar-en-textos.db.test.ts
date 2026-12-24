import { describe, expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { buscarEnTextos } from "./buscar-en-textos";
import { indexarTexto } from "@/features/expediente/server/indexar-texto";

async function documento(proyectoId: string, texto: string, indexar = true) {
  const doc = await crearDocumentoConVersion(proyectoId);
  await guardarTextoDocumento({ versionId: doc.versionId, texto, version: 3, estado: "texto", paginas: 1, sha256: "a" });
  if (indexar) await indexarTexto(doc.versionId, texto);
  return doc.id;
}

describe("buscarEnTextos contra Postgres", () => {
  it("ordena la frase, luego las palabras sueltas y al final los relacionados", async () => {
    const { id } = await crearProyecto();
    const relacionado = await documento(id, "Mejoramiento del sistema de agua veredal");
    const sueltas = await documento(id, "La red veredal depende de los acueductos");
    const frase = await documento(id, "Estudio del Acueducto Veredal de Apía");
    await documento(id, "Acueducto urbano");
    await documento((await crearProyecto()).id, "Acueducto veredal de otro proyecto");

    const resultados = await buscarEnTextos(id, "acueducto veredal");
    expect(resultados.map((r) => ({ ...r, extracto: r.extracto.map((t) => t.texto).join("") }))).toEqual([
      { id: frase, relacionado: false, extracto: "Estudio del Acueducto Veredal de Apía" },
      { id: sueltas, relacionado: false, extracto: "La red veredal depende de los acueductos" },
      { id: relacionado, relacionado: true, extracto: "Mejoramiento del sistema de agua veredal" },
    ]);
  });

  it("encuentra una palabra a medio escribir y los textos sin indexar", async () => {
    const { id } = await crearProyecto();
    const doc = await documento(id, "Acueducto veredal", false);
    expect((await buscarEnTextos(id, "acued")).map((d) => d.id)).toEqual([doc]);
    expect(await buscarEnTextos(id, "de la")).toEqual([]);
  });
});
