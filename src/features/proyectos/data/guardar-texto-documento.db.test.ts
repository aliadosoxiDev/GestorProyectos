import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, textosDocumento, versionesDocumento } from "@/db/schema";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarTextoDocumento } from "./guardar-texto-documento";

async function nuevaVersion() {
  const proyecto = await crearProyecto();
  return crearDocumentoConVersion(proyecto.id, "dts.docx");
}

describe("guardarTextoDocumento contra Postgres", () => {
  it("reemplaza el texto de una extracción anterior y guarda la huella en la versión", async () => {
    const { versionId } = await nuevaVersion();

    await guardarTextoDocumento({ versionId, version: 1, estado: "danado", paginas: 0, texto: null, sha256: "a" });
    await guardarTextoDocumento({ versionId, version: 2, estado: "texto", paginas: 0, texto: "# Diagnóstico", sha256: "b" });

    const filas = await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ version: 2, estado: "texto", texto: "# Diagnóstico" });
    const [version] = await db.select().from(versionesDocumento).where(eq(versionesDocumento.id, versionId));
    expect(version.sha256).toBe("b");
  });

  it("se borra con el documento", async () => {
    const { id, versionId } = await nuevaVersion();
    await guardarTextoDocumento({ versionId, version: 1, estado: "texto", paginas: 0, texto: "x", sha256: "a" });

    await db.delete(documentos).where(eq(documentos.id, id));

    expect(await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId))).toEqual([]);
  });
});
