import { describe, expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarTextoDocumento } from "./guardar-texto-documento";
import { buscarContenido } from "./buscar-contenido";
import { crearVersionDocumento } from "./crear-version-documento";

describe("buscarContenido", () => {
  it("busca texto literal del proyecto solo en versiones vigentes", async () => {
    const proyecto = await crearProyecto();
    const doc = await crearDocumentoConVersion(proyecto.id);
    const otro = await crearDocumentoConVersion((await crearProyecto()).id);
    for (const { versionId } of [doc, otro]) {
      await guardarTextoDocumento({ versionId, texto: "Diagnóstico de Apía", version: 3, estado: "texto", paginas: 1, sha256: "a".repeat(64) });
    }
    expect(await buscarContenido(proyecto.id, "APIA")).toEqual([{ id: doc.id, texto: "Diagnóstico de Apía" }]);
    expect(await buscarContenido(proyecto.id, "Di%")).toEqual([]);
    await crearVersionDocumento({
      proyectoId: proyecto.id, documentoId: doc.id, origen: "manual", creadaPor: null,
      storagePath: crypto.randomUUID(), tamanoBytes: 20, mimeType: "application/pdf", sha256: null,
    });
    expect(await buscarContenido(proyecto.id, "Apía")).toEqual([]);
  });
});
