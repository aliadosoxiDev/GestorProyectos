import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, formatosLlenados, versionesDocumento } from "@/db/schema";
import { crearIdeacion } from "@/features/ideacion/data/crear-ideacion";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { detenerFormatosDe } from "./detener-formatos";
import { encolarFormato } from "./encolar-formato";
import { formatoSigue } from "./formato-sigue";
import { guardarFormatoLlenado } from "./guardar-formato-llenado";
import { marcarFormatoFallido } from "./marcar-formato-fallido";
import { marcarFormatoLlenando } from "./marcar-formato-llenando";
import { prepararFormatos } from "./preparar-formatos";

const FORMATO = "plantilla-requerimientos-mga";

/** Un proyecto en ideación con una ideación, para enlazar los formatos. */
async function preparar() {
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: await crearUsuario(), indicaciones: null, basadaEn: null, respuestas: [] });
  const preparar = () => prepararFormatos({ proyectoId: proyecto.id, ideacionId: ideacion.id, formatos: [FORMATO], aplicables: [FORMATO] });
  await preparar();
  return { proyecto, preparar };
}

const lleno = (proyectoId: string, storagePath: string) => ({
  proyectoId,
  formato: FORMATO,
  documento: { nombre: "Plantilla de requerimientos MGA.xlsx", storagePath, mimeType: "application/xlsx", tamanoBytes: 10 },
  pendientes: ["Código BPIN"],
  llenados: 12,
  modelo: "claude",
  tokensEntrada: 100,
  tokensSalida: 50,
});

describe("formatos llenados contra Postgres", () => {
  it("registra el documento, y al volver a llenar le agrega una versión nueva", async () => {
    const { proyecto, preparar: prepararOtraVez } = await preparar();

    const primero = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));
    const [fila] = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(fila).toMatchObject({ estado: "listo", documentoId: primero.documentoId, pendientes: ["Código BPIN"], llenados: 12 });

    // Preparar otra vez no suelta el documento hasta que llegue el nuevo.
    await prepararOtraVez();
    const [preparada] = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(preparada).toMatchObject({ estado: "pendiente", documentoId: primero.documentoId });

    const segundo = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/dos.xlsx`));
    expect(segundo.documentoId).toBe(primero.documentoId);
    const docs = await db
      .select({ id: documentos.id, versionActualId: documentos.versionActualId })
      .from(documentos)
      .where(eq(documentos.proyectoId, proyecto.id));
    expect(docs).toEqual([{ id: primero.documentoId, versionActualId: segundo.versionId }]);
    const versiones = await db.select().from(versionesDocumento).where(eq(versionesDocumento.documentoId, primero.documentoId));
    expect(versiones.map((v) => [v.numero, v.storagePath]).sort()).toEqual([
      [1, `${proyecto.id}/uno.xlsx`],
      [2, `${proyecto.id}/dos.xlsx`],
    ]);
  });

  it("al preparar otra vez quita de la lista los formatos que ya no aplican y deja su documento en el expediente", async () => {
    const { proyecto } = await preparar();
    const ideacionId = (await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id)))[0].ideacionId!;
    const { documentoId } = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));

    await prepararFormatos({ proyectoId: proyecto.id, ideacionId, formatos: ["anexo-8-matriz-riesgos"], aplicables: ["anexo-8-matriz-riesgos"] });
    const filas = await db.select({ formato: formatosLlenados.formato }).from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(filas).toEqual([{ formato: "anexo-8-matriz-riesgos" }]);
    const [doc] = await db.select({ eliminadoEn: documentos.eliminadoEn }).from(documentos).where(eq(documentos.id, documentoId));
    expect(doc).toEqual({ eliminadoEn: null });

    await prepararFormatos({ proyectoId: proyecto.id, ideacionId, formatos: [], aplicables: [] });
    expect(await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id))).toEqual([]);
  });

  it("no toca un formato que aplica y no se pide, p. ej. un borrador adelantado", async () => {
    const { proyecto } = await preparar();
    const ideacionId = (await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id)))[0].ideacionId!;
    const { documentoId } = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));

    const otro = "anexo-8-matriz-riesgos";
    await prepararFormatos({ proyectoId: proyecto.id, ideacionId, formatos: [otro], aplicables: [FORMATO, otro] });

    const filas = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    const porFormato = new Map(filas.map((f) => [f.formato, f]));
    expect(porFormato.get(FORMATO)).toMatchObject({ estado: "listo", documentoId });
    expect(porFormato.get(otro)).toMatchObject({ estado: "pendiente" });
  });

  it("si alguien quitó el documento del expediente, el formato llenado crea uno nuevo", async () => {
    const { proyecto } = await preparar();
    const primero = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));
    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, primero.documentoId));

    const segundo = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/dos.xlsx`));

    expect(segundo.documentoId).not.toBe(primero.documentoId);
  });

  it("marca el fallo sin quitar el documento que ya había", async () => {
    const { proyecto, preparar: prepararOtraVez } = await preparar();
    const { documentoId } = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));

    // Una corrida que llega tarde no daña el que ya quedó listo.
    await marcarFormatoFallido({ proyectoId: proyecto.id, formato: FORMATO, error: "Sin red" });
    expect((await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id)))[0].estado).toBe("listo");
    await prepararOtraVez();
    await marcarFormatoFallido({ proyectoId: proyecto.id, formato: FORMATO, error: "Sin red" });

    const [fila] = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(fila).toMatchObject({ estado: "fallido", error: "Sin red", documentoId });
  });

  it("encola solo el formato pedido sin tocar los demás y conserva su documento", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: await crearUsuario(), indicaciones: null, basadaEn: null, respuestas: [] });
    const otro = "anexo-8-matriz-riesgos";
    await prepararFormatos({ proyectoId: proyecto.id, ideacionId: ideacion.id, formatos: [FORMATO, otro], aplicables: [FORMATO, otro] });

    const docOtro = await guardarFormatoLlenado({ ...lleno(proyecto.id, `${proyecto.id}/otro.xlsx`), formato: otro });
    const docFallido = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));
    await marcarFormatoFallido({ proyectoId: proyecto.id, formato: FORMATO, error: "Error de parseo" });

    await encolarFormato({ proyectoId: proyecto.id, formato: FORMATO, ideacionId: ideacion.id });
    // Uno que no estaba en la lista entra en cola: el equipo lo pidió antes de su etapa.
    await encolarFormato({ proyectoId: proyecto.id, formato: "certificado-alcalde", ideacionId: ideacion.id });

    const filas = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    const porFormato = new Map(filas.map((f) => [f.formato, f]));
    expect(porFormato.get(FORMATO)).toMatchObject({ estado: "pendiente", error: null, finalizadoEn: null, documentoId: docFallido.documentoId });
    expect(porFormato.get(otro)).toMatchObject({ estado: "listo", documentoId: docOtro.documentoId });
    expect(porFormato.get("certificado-alcalde")).toMatchObject({ estado: "pendiente", documentoId: null });
  });

  it("detener conserva los listos, y la corrida detenida no guarda ni toca la siguiente", async () => {
    const { proyecto, preparar: prepararOtraVez } = await preparar();
    const de = { proyectoId: proyecto.id, formato: FORMATO };
    const vieja = (await marcarFormatoLlenando(de))!;
    expect(await formatoSigue({ ...de, corrida: vieja })).toBe(true);
    expect(await detenerFormatosDe(proyecto.id)).toBe(true);
    expect(await formatoSigue({ ...de, corrida: vieja })).toBe(false);
    expect(await marcarFormatoLlenando(de)).toBeNull();

    await prepararOtraVez();
    await new Promise((r) => setTimeout(r, 5));
    const nueva = (await marcarFormatoLlenando(de))!;
    await expect(guardarFormatoLlenado({ ...lleno(proyecto.id, `${proyecto.id}/tarde.xlsx`), corrida: vieja })).rejects.toThrow("se detuvo");
    expect(await formatoSigue({ ...de, corrida: nueva })).toBe(true);
    await guardarFormatoLlenado({ ...lleno(proyecto.id, `${proyecto.id}/nueva.xlsx`), corrida: nueva });
    expect(await detenerFormatosDe(proyecto.id)).toBe(false);
  });
});
