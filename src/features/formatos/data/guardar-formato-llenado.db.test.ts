import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, formatosLlenados } from "@/db/schema";
import { crearIdeacion } from "@/features/ideacion/data/crear-ideacion";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { guardarFormatoLlenado } from "./guardar-formato-llenado";
import { marcarFormatoFallido } from "./marcar-formato-fallido";
import { prepararFormatos } from "./preparar-formatos";

const FORMATO = "plantilla-requerimientos-mga";

/** Un proyecto en ideación con una ideación, para enlazar los formatos. */
async function preparar() {
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: await crearUsuario(), indicaciones: null, basadaEn: null, respuestas: [] });
  const preparar = () => prepararFormatos({ proyectoId: proyecto.id, ideacionId: ideacion.id, formatos: [FORMATO] });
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
  it("registra el documento, y al volver a llenar reemplaza el anterior y devuelve su ruta", async () => {
    const { proyecto, preparar: prepararOtraVez } = await preparar();

    const primero = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));
    expect(primero.anterior).toBeNull();
    const [fila] = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(fila).toMatchObject({ estado: "listo", documentoId: primero.documentoId, pendientes: ["Código BPIN"], llenados: 12 });

    // Preparar otra vez no suelta el documento hasta que llegue el nuevo.
    await prepararOtraVez();
    const [preparada] = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(preparada).toMatchObject({ estado: "pendiente", documentoId: primero.documentoId });

    const segundo = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/dos.xlsx`));
    expect(segundo.anterior).toBe(`${proyecto.id}/uno.xlsx`);
    const docs = await db.select({ id: documentos.id }).from(documentos).where(eq(documentos.proyectoId, proyecto.id));
    expect(docs).toEqual([{ id: segundo.documentoId }]);
  });

  it("marca el fallo sin quitar el documento que ya había", async () => {
    const { proyecto } = await preparar();
    const { documentoId } = await guardarFormatoLlenado(lleno(proyecto.id, `${proyecto.id}/uno.xlsx`));

    await marcarFormatoFallido({ proyectoId: proyecto.id, formato: FORMATO, error: "Sin red" });

    const [fila] = await db.select().from(formatosLlenados).where(eq(formatosLlenados.proyectoId, proyecto.id));
    expect(fila).toMatchObject({ estado: "fallido", error: "Sin red", documentoId });
  });
});
