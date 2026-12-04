import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, textosDocumento } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { crearDocumento } from "./crear-documento";
import { guardarTextoDocumento } from "./guardar-texto-documento";

async function nuevoDocumento() {
  const proyecto = await crearProyecto();
  const { id } = await crearDocumento({
    proyectoId: proyecto.id,
    nombre: "dts.docx",
    storagePath: `${proyecto.id}/${crypto.randomUUID()}-dts.docx`,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    tamanoBytes: 1_000,
  });
  return id;
}

describe("guardarTextoDocumento contra Postgres", () => {
  it("reemplaza el texto de una versión anterior", async () => {
    const documentoId = await nuevoDocumento();

    await guardarTextoDocumento({ documentoId, version: 1, estado: "danado", paginas: 0, texto: null, sha256: "a" });
    await guardarTextoDocumento({ documentoId, version: 2, estado: "texto", paginas: 0, texto: "# Diagnóstico", sha256: "b" });

    const filas = await db.select().from(textosDocumento).where(eq(textosDocumento.documentoId, documentoId));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ version: 2, estado: "texto", texto: "# Diagnóstico", sha256: "b" });
  });

  it("se borra con el documento", async () => {
    const documentoId = await nuevoDocumento();
    await guardarTextoDocumento({ documentoId, version: 1, estado: "texto", paginas: 0, texto: "x", sha256: "a" });

    await db.delete(documentos).where(eq(documentos.id, documentoId));

    expect(await db.select().from(textosDocumento).where(eq(textosDocumento.documentoId, documentoId))).toEqual([]);
  });
});
