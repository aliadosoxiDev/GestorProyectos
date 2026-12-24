import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { textosDocumento } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { crearVersionDocumento } from "./crear-version-documento";
import { obtenerDocumentoConTexto } from "./obtener-documento-con-texto";
import { obtenerDocumentoProyecto } from "./obtener-documento-proyecto";

describe("obtenerDocumentoProyecto y obtenerDocumentoConTexto contra Postgres", () => {
  it("solo devuelve documentos que pertenecen al proyecto indicado", async () => {
    const [proyecto, otro] = [await crearProyecto(), await crearProyecto()];
    const doc = await crearDocumentoConVersion(proyecto.id, "soporte.pdf");
    await db.insert(textosDocumento).values({ versionId: doc.versionId, version: 2, estado: "texto", paginas: 3, texto: "Contenido del soporte" });

    expect(await obtenerDocumentoProyecto(proyecto.id, doc.id)).toMatchObject({
      id: doc.id,
      proyectoId: proyecto.id,
      nombre: "soporte.pdf",
      versionId: doc.versionId,
      numero: 1,
    });
    expect(await obtenerDocumentoProyecto(otro.id, doc.id)).toBeNull();

    expect(await obtenerDocumentoConTexto(proyecto.id, doc.id)).toMatchObject({
      id: doc.id,
      texto: { estado: "texto", paginas: 3, texto: "Contenido del soporte" },
    });
    expect(await obtenerDocumentoConTexto(otro.id, doc.id)).toBeNull();
  });

  it("abre la versión actual o la pedida, y no una de otro documento", async () => {
    const proyecto = await crearProyecto();
    const doc = await crearDocumentoConVersion(proyecto.id, "presupuesto.xlsx");
    const otro = await crearDocumentoConVersion(proyecto.id, "mga.pdf");
    const nueva = await crearVersionDocumento({
      proyectoId: proyecto.id,
      documentoId: doc.id,
      origen: "manual",
      storagePath: `${proyecto.id}/presupuesto-v2.xlsx`,
      mimeType: "application/pdf",
      tamanoBytes: 300,
      sha256: null,
      creadaPor: null,
    });

    expect(await obtenerDocumentoProyecto(proyecto.id, doc.id)).toMatchObject({ versionId: nueva?.versionId, numero: 2, tamanoBytes: 300 });
    expect(await obtenerDocumentoProyecto(proyecto.id, doc.id, doc.versionId)).toMatchObject({ versionId: doc.versionId, numero: 1 });
    expect(await obtenerDocumentoConTexto(proyecto.id, doc.id, doc.versionId)).toMatchObject({ versionId: doc.versionId, texto: null });
    expect(await obtenerDocumentoProyecto(proyecto.id, doc.id, otro.versionId)).toBeNull();
  });
});
