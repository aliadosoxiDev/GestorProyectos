import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, fragmentosDocumento, textosDocumento } from "@/db/schema";
import { fragmentosParaIndice, huellaTexto, VERSION_INDICE } from "@/lib/ai/recuperacion";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { guardarFragmentos } from "./guardar-fragmentos";
import { guardarTextoDocumento } from "./guardar-texto-documento";
import { versionesPorIndexar } from "./versiones-por-indexar";
import { indexarVersion } from "../server/indexar-texto";

async function versionConTexto(texto: string, proyectoId?: string) {
  const proyecto = proyectoId ?? (await crearProyecto()).id;
  const doc = await crearDocumentoConVersion(proyecto, "encuesta.docx");
  await guardarTextoDocumento({ versionId: doc.versionId, version: 3, estado: "texto", paginas: 0, texto, sha256: "a" });
  return { ...doc, proyectoId: proyecto };
}

const TEXTO = "[Página 1]\nSedes educativas de Quinchía\n[Página 2]\n" + "La sede Alto Chuscal reporta velocidad nula. ".repeat(40);

describe("guardarFragmentos contra Postgres", () => {
  it("guarda los fragmentos con su tsvector y marca el texto como indexado", async () => {
    const { versionId } = await versionConTexto(TEXTO);
    const fragmentos = fragmentosParaIndice(TEXTO);

    expect(await guardarFragmentos(versionId, huellaTexto(TEXTO), VERSION_INDICE, fragmentos)).toBe(true);

    const filas = await db.select().from(fragmentosDocumento).where(eq(fragmentosDocumento.versionId, versionId)).orderBy(fragmentosDocumento.orden);
    expect(filas).toHaveLength(fragmentos.length);
    expect(filas[0]).toMatchObject({ orden: 0, pagina: 1, desde: fragmentos[0].desde, texto: fragmentos[0].texto, largo: fragmentos[0].largo });
    expect(filas[0].temas).toEqual(fragmentos[0].temas);
    // Los términos quedan buscables y con posiciones: un par contiguo se encuentra como frase.
    const [{ n }] = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from ${fragmentosDocumento}
      where ${fragmentosDocumento.versionId} = ${versionId} and ${fragmentosDocumento.terminos} @@ to_tsquery('simple', 'alto <-> chuscal')`);
    expect(n).toBe(fragmentos.length - 1);
    const [texto] = await db.select().from(textosDocumento).where(eq(textosDocumento.versionId, versionId));
    expect(texto.indice).toBe(VERSION_INDICE);
  });

  it("no guarda nada si el texto cambió mientras se fragmentaba", async () => {
    const { versionId } = await versionConTexto(TEXTO);

    expect(await guardarFragmentos(versionId, huellaTexto("otro texto"), VERSION_INDICE, fragmentosParaIndice("otro texto"))).toBe(false);

    expect(await db.select().from(fragmentosDocumento).where(eq(fragmentosDocumento.versionId, versionId))).toEqual([]);
  });

  it("reemplaza los fragmentos de una indexación anterior", async () => {
    const { versionId } = await versionConTexto(TEXTO);
    const fragmentos = fragmentosParaIndice(TEXTO);
    await guardarFragmentos(versionId, huellaTexto(TEXTO), VERSION_INDICE, fragmentos);
    await guardarFragmentos(versionId, huellaTexto(TEXTO), VERSION_INDICE, fragmentos.slice(0, 1));

    expect(await db.select().from(fragmentosDocumento).where(eq(fragmentosDocumento.versionId, versionId))).toHaveLength(1);
  });

  it("versionesPorIndexar lista las vigentes sin índice actual, e indexarVersion las saca de la lista", async () => {
    const a = await versionConTexto(TEXTO);
    const b = await versionConTexto("Presupuesto", a.proyectoId);
    const borrado = await versionConTexto("Borrado", a.proyectoId);
    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, borrado.id));
    const otroExtractor = await crearDocumentoConVersion(a.proyectoId, "viejo.pdf");
    await guardarTextoDocumento({ versionId: otroExtractor.versionId, version: 2, estado: "texto", paginas: 0, texto: "viejo", sha256: "b" });

    const pendientes = () => versionesPorIndexar({ extraccion: 3, indice: VERSION_INDICE, proyectoId: a.proyectoId });
    expect(new Set(await pendientes())).toEqual(new Set([a.versionId, b.versionId]));

    expect(await indexarVersion(a.versionId)).toBe(fragmentosParaIndice(TEXTO).length);
    expect(await pendientes()).toEqual([b.versionId]);
    expect(await versionesPorIndexar({ extraccion: 3, indice: VERSION_INDICE + 1, proyectoId: a.proyectoId })).toHaveLength(2);
  });
});
