import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, textosDocumento } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { obtenerDocumentoConTexto } from "./obtener-documento-con-texto";
import { obtenerDocumentoProyecto } from "./obtener-documento-proyecto";

describe("obtenerDocumentoProyecto y obtenerDocumentoConTexto contra Postgres", () => {
  it("solo devuelve documentos que pertenecen al proyecto indicado", async () => {
    const [proyecto, otro] = [await crearProyecto(), await crearProyecto()];
    const [doc] = await db
      .insert(documentos)
      .values({
        proyectoId: proyecto.id,
        nombre: "soporte.pdf",
        storagePath: `${proyecto.id}/${crypto.randomUUID()}-soporte.pdf`,
        mimeType: "application/pdf",
        tamanoBytes: 120,
      })
      .returning();

    await db.insert(textosDocumento).values({
      documentoId: doc.id,
      version: 2,
      estado: "texto",
      paginas: 3,
      texto: "Contenido del soporte",
    });

    expect(await obtenerDocumentoProyecto(proyecto.id, doc.id)).toMatchObject({
      id: doc.id,
      proyectoId: proyecto.id,
      nombre: "soporte.pdf",
    });
    expect(await obtenerDocumentoProyecto(otro.id, doc.id)).toBeNull();

    expect(await obtenerDocumentoConTexto(proyecto.id, doc.id)).toMatchObject({
      id: doc.id,
      texto: { estado: "texto", paginas: 3, texto: "Contenido del soporte" },
    });
    expect(await obtenerDocumentoConTexto(otro.id, doc.id)).toBeNull();
  });
});
