import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, fragmentosDocumento, textosDocumento, versionesDocumento } from "@/db/schema";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { indexarTexto } from "../server/indexar-texto";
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

  it("calcula la huella y el largo del texto como huellaTexto", async () => {
    const { versionId } = await nuevaVersion();
    const texto = "Diagnóstico de la sede Ñame | 12 aulas";

    await guardarTextoDocumento({ versionId, version: 1, estado: "texto", paginas: 0, texto, sha256: "a" });

    const [fila] = await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId));
    expect(fila).toMatchObject({ huella: huellaTexto(texto), caracteres: texto.length, indice: null });
  });

  it("conserva los fragmentos si el texto no cambia y los borra si cambia", async () => {
    const { versionId } = await nuevaVersion();
    const guardar = (texto: string) => guardarTextoDocumento({ versionId, version: 1, estado: "texto", paginas: 0, texto, sha256: "a" });
    const fragmentos = () => db.select().from(fragmentosDocumento).where(eq(fragmentosDocumento.versionId, versionId));
    const indice = async () => (await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId)))[0].indice;

    await guardar("Presupuesto de la obra");
    expect(await indexarTexto(versionId, "Presupuesto de la obra")).toBe(1);
    await guardar("Presupuesto de la obra");
    expect(await fragmentos()).toHaveLength(1);
    expect(await indice()).not.toBeNull();

    await guardar("Cronograma de la obra");
    expect(await fragmentos()).toEqual([]);
    expect(await indice()).toBeNull();
  });

  it("se borra con el documento", async () => {
    const { id, versionId } = await nuevaVersion();
    await guardarTextoDocumento({ versionId, version: 1, estado: "texto", paginas: 0, texto: "x", sha256: "a" });

    await db.delete(documentos).where(eq(documentos.id, id));

    expect(await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId))).toEqual([]);
  });
});

it("dos extracciones automáticas usan el primer texto confirmado y una versión nueva sí lo reemplaza", async () => {
  const { versionId } = await nuevaVersion();
  const guardar = (texto: string, version = 3) => guardarTextoDocumento({
    versionId, texto, version, conservarVigente: true, estado: "texto", paginas: 1, sha256: "igual",
  });
  const resultados = await Promise.all([guardar("OCR uno"), guardar("OCR dos")]);
  const [fila] = await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId));
  expect(resultados.filter(Boolean)).toEqual([{ estado: "texto", paginas: 1, texto: fila.texto }]);
  expect(fila.huella).toBe(huellaTexto(fila.texto!));
  await guardar("Nueva extracción", 4);
  expect(await guardar("Antigua")).toMatchObject({ texto: "Nueva extracción" });
});
