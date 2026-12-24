import { expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { crearVersionDocumento } from "@/features/expediente/data/crear-version-documento";
import { textosLote } from "./textos-lote";

it("solo devuelve el texto vigente del lote y proyecto solicitados", async () => {
  const proyecto = await crearProyecto();
  const doc = await crearDocumentoConVersion(proyecto.id);
  const otro = await crearDocumentoConVersion((await crearProyecto()).id);
  for (const { versionId } of [doc, otro]) {
    await guardarTextoDocumento({ versionId, texto: "Acta", version: 3, estado: "texto", paginas: 1, sha256: "a".repeat(64) });
  }
  const versiones = [doc.versionId, otro.versionId];
  expect(await textosLote(proyecto.id, versiones)).toEqual([{ versionId: doc.versionId, texto: "Acta", nombre: "soporte.pdf", mimeType: "application/pdf" }]);
  await crearVersionDocumento({
    proyectoId: proyecto.id, documentoId: doc.id, origen: "manual", creadaPor: null,
    storagePath: crypto.randomUUID(), tamanoBytes: 20, mimeType: "application/pdf", sha256: null,
  });
  expect(await textosLote(proyecto.id, versiones)).toEqual([]);
});
