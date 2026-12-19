import { guardarRevalidacion } from "./guardar-revalidacion";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones, type DatosDocumento, type EstadoFormulacion } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { anotarErrorPdf } from "./anotar-error-pdf";
import { crearFormulacion } from "./crear-formulacion";
import { guardarPdfRearmado } from "./guardar-pdf-rearmado";

async function preparar({ estado = "esperando_revision", ediciones }: { estado?: EstadoFormulacion; ediciones: number }) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "en_formulacion" });
  const { id } = (await crearFormulacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null }))!;
  await db.update(formulaciones).set({ estado, pdfPath: "p/formulacion/f.pdf", edicionesDocumento: ediciones }).where(eq(formulaciones.id, id));
  return id;
}

const SIN_DATOS: DatosDocumento = { modelo: null, presupuesto: null, cronograma: null };

const fila = async (id: string) => (await db.select().from(formulaciones).where(eq(formulaciones.id, id)))[0];

describe("guardarPdfRearmado contra Postgres", () => {
  it("deja vigente el PDF de la edición, borra el error y devuelve el anterior para borrarlo", async () => {
    const id = await preparar({ ediciones: 1 });
    await anotarErrorPdf({ formulacionId: id, edicion: 1, error: "No compiló" });

    expect(await guardarPdfRearmado({ formulacionId: id, edicion: 1, pdfPath: "p/formulacion/f-1.pdf", datos: SIN_DATOS })).toEqual({ guardado: true, sobra: "p/formulacion/f.pdf" });
    expect(await fila(id)).toMatchObject({ pdfPath: "p/formulacion/f-1.pdf", pdfDeEdicion: 1, errorPdf: null, datos: SIN_DATOS });
  });

  it("no pisa un PDF más nuevo y en un reintento no manda a borrar el vigente", async () => {
    const id = await preparar({ ediciones: 2 });
    await guardarPdfRearmado({ formulacionId: id, edicion: 2, pdfPath: "p/formulacion/f-2.pdf", datos: SIN_DATOS });

    expect(await guardarPdfRearmado({ formulacionId: id, edicion: 1, pdfPath: "p/formulacion/f-1.pdf", datos: SIN_DATOS })).toEqual({ guardado: false, sobra: "p/formulacion/f-1.pdf" });
    expect(await guardarPdfRearmado({ formulacionId: id, edicion: 2, pdfPath: "p/formulacion/f-2.pdf", datos: SIN_DATOS })).toEqual({ guardado: false, sobra: null });
    expect((await fila(id)).pdfPath).toBe("p/formulacion/f-2.pdf");
  });

  it("no toca una formulación que ya no espera revisión", async () => {
    const id = await preparar({ estado: "aprobada", ediciones: 1 });
    expect(await guardarPdfRearmado({ formulacionId: id, edicion: 1, pdfPath: "p/formulacion/f-1.pdf", datos: SIN_DATOS })).toEqual({ guardado: false, sobra: "p/formulacion/f-1.pdf" });
    expect((await fila(id)).pdfPath).toBe("p/formulacion/f.pdf");
  });

  it("el error de una edición vieja no se anota si ya hay otra", async () => {
    const id = await preparar({ ediciones: 2 });
    await anotarErrorPdf({ formulacionId: id, edicion: 1, error: "No compiló" });
    expect((await fila(id)).errorPdf).toBeNull();
  });
});

describe("guardarRevalidacion contra Postgres", () => {
  it("solo publica el dictamen vigente y suma el consumo una vez", async () => {
    const formulacionId = await preparar({ ediciones: 2 });
    const guardar = (edicion: number) => guardarRevalidacion({
      formulacionId, edicion,
      validacion: { pasa: false, resumen: "Revisar cifras", observaciones: [] },
      usage: { entrada: 10, salida: 5, cacheLectura: 3, cacheEscritura: 4 },
      omitidos: ["anexo.pdf"],
    });
    expect(await guardar(1)).toBe(false);
    expect(await guardar(2)).toBe(true);
    expect(await guardar(2)).toBe(false);
    expect(await fila(formulacionId)).toMatchObject({
      validacion: { edicion: 2, resumen: "Revisar cifras" },
      tokensEntrada: 10, tokensSalida: 5, tokensCacheLectura: 3, tokensCacheEscritura: 4,
      documentosOmitidos: ["anexo.pdf"], pdfDeEdicion: 0,
    });
    await db.update(formulaciones).set({ estado: "rechazada", edicionesDocumento: 3 }).where(eq(formulaciones.id, formulacionId));
    expect(await guardar(3)).toBe(false);
  });

  it("un dictamen reutilizado pasa a la edición nueva sin sumar consumo ni tocar los omitidos", async () => {
    const formulacionId = await preparar({ ediciones: 1 });
    const validacion = { pasa: true, resumen: "Bien", observaciones: [], huella: "abc" };
    await guardarRevalidacion({ formulacionId, edicion: 1, validacion, usage: { entrada: 10, salida: 5, cacheLectura: 0, cacheEscritura: 0 }, omitidos: ["anexo.pdf"] });
    await db.update(formulaciones).set({ edicionesDocumento: 3 }).where(eq(formulaciones.id, formulacionId));

    expect(await guardarRevalidacion({ formulacionId, edicion: 3, validacion })).toBe(true);
    expect(await fila(formulacionId)).toMatchObject({
      validacion: { edicion: 3, huella: "abc" },
      tokensEntrada: 10, tokensSalida: 5, documentosOmitidos: ["anexo.pdf"],
    });
  });
});
