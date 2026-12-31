import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { expedienteVigente } from "@/db/expediente";
import { documentos, versionesDocumento } from "@/db/schema";
import { citarVersion, crearDocumentoConVersion, crearEvaluacion, crearProyecto } from "@test/db/fixtures";
import { crearDocumento } from "./crear-documento";
import { crearVersionDocumento } from "./crear-version-documento";
import { eliminarDocumento } from "./eliminar-documento";
import { listarVersionesDocumento } from "./listar-versiones-documento";
import { registrarDocumentoGenerado } from "./registrar-documento-generado";

const archivo = (proyectoId: string, ruta: string, sha256: string | null = null) => ({
  storagePath: `${proyectoId}/${ruta}`,
  mimeType: "application/pdf",
  tamanoBytes: 50,
  sha256,
});

describe("versiones de documentos contra Postgres", () => {
  it("reemplazar crea la versión siguiente y la deja como actual, salvo que el archivo sea idéntico", async () => {
    const proyecto = await crearProyecto();
    const doc = await crearDocumentoConVersion(proyecto.id, "mga.pdf", "aaa");
    const base = { proyectoId: proyecto.id, documentoId: doc.id, origen: "manual" as const, creadaPor: null };

    expect(await crearVersionDocumento({ ...base, ...archivo(proyecto.id, "igual.pdf", "aaa") })).toEqual({ versionId: doc.versionId, igual: true });
    const segunda = await crearVersionDocumento({ ...base, ...archivo(proyecto.id, "dos.pdf", "bbb") });
    const tercera = await crearVersionDocumento({ ...base, ...archivo(proyecto.id, "tres.pdf") });

    const historial = await listarVersionesDocumento(proyecto.id, doc.id);
    expect(historial.map((v) => [v.numero, v.actual])).toEqual([
      [3, true],
      [2, false],
      [1, false],
    ]);
    expect(historial[0].id).toBe(tercera?.versionId);
    expect(segunda?.igual).toBe(false);
    const [vigente] = await expedienteVigente(proyecto.id);
    expect(vigente).toMatchObject({ id: doc.id, versionId: tercera?.versionId, numero: 3, storagePath: `${proyecto.id}/tres.pdf` });
  });

  it("no reemplaza a mano un documento que viene de Drive ni uno de otro proyecto", async () => {
    const [proyecto, otro] = [await crearProyecto(), await crearProyecto()];
    const deDrive = await crearDocumento({ proyectoId: proyecto.id, nombre: "acta.pdf", origen: "drive", subidoPor: null, ...archivo(proyecto.id, "acta.pdf") });

    expect(
      await crearVersionDocumento({ proyectoId: proyecto.id, documentoId: deDrive.id, origen: "manual", creadaPor: null, ...archivo(proyecto.id, "x.pdf") }),
    ).toBeNull();
    expect(
      await crearVersionDocumento({ proyectoId: otro.id, documentoId: deDrive.id, origen: "drive", creadaPor: null, ...archivo(otro.id, "y.pdf") }),
    ).toBeNull();
  });

  it("un archivo generado por Hugo queda como versión siguiente, y como documento nuevo si quitaron el anterior", async () => {
    const proyecto = await crearProyecto();
    const generado = (nombre: string, ruta: string) => ({ nombre, storagePath: `${proyecto.id}/${ruta}`, mimeType: "application/pdf", tamanoBytes: 50 });
    const registrar = (anterior: string | null, nombre: string, ruta = nombre) =>
      db.transaction((tx) => registrarDocumentoGenerado(tx, proyecto.id, anterior, generado(nombre, ruta)));

    const primero = await registrar(null, "uno.pdf");
    const segundo = await registrar(primero.documentoId, "dos.pdf");
    const tercero = await registrar(primero.documentoId, "dos.pdf", "dos-rehecho.pdf");

    expect([segundo.documentoId, tercero.documentoId]).toEqual([primero.documentoId, primero.documentoId]);
    const historial = await listarVersionesDocumento(proyecto.id, primero.documentoId);
    expect(historial.map((v) => [v.id, v.numero, v.actual])).toEqual([
      [tercero.versionId, 3, true],
      [segundo.versionId, 2, false],
      [primero.versionId, 1, false],
    ]);
    const [doc] = await db.select().from(documentos).where(eq(documentos.id, primero.documentoId));
    expect(doc).toMatchObject({ nombre: "dos.pdf", origen: "manual", subidoPor: null });

    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, primero.documentoId));
    const cuarto = await registrar(primero.documentoId, "tres.pdf");
    expect(cuarto.documentoId).not.toBe(primero.documentoId);
  });

  it("si falla la transacción de quien lo pidió, el archivo generado no queda en el expediente", async () => {
    const proyecto = await crearProyecto();
    const archivoGenerado = { nombre: "uno.pdf", storagePath: `${proyecto.id}/uno.pdf`, mimeType: "application/pdf", tamanoBytes: 50 };

    await expect(
      db.transaction(async (tx) => {
        await registrarDocumentoGenerado(tx, proyecto.id, null, archivoGenerado);
        throw new Error("se detuvo");
      }),
    ).rejects.toThrow("se detuvo");

    expect(await db.select().from(documentos).where(eq(documentos.proyectoId, proyecto.id))).toEqual([]);
  });

  it("eliminar borra el documento y sus archivos si ninguna evaluación lo leyó", async () => {
    const proyecto = await crearProyecto();
    const doc = await crearDocumentoConVersion(proyecto.id, "borrador.pdf");

    const resultado = await eliminarDocumento(proyecto.id, doc.id);

    expect(resultado?.archivos).toHaveLength(1);
    expect(await db.select().from(documentos).where(eq(documentos.id, doc.id))).toEqual([]);
    expect(await eliminarDocumento(proyecto.id, doc.id)).toBeNull();
  });

  it("eliminar uno que leyó una evaluación lo saca del expediente y conserva sus versiones", async () => {
    const proyecto = await crearProyecto();
    const doc = await crearDocumentoConVersion(proyecto.id, "presupuesto.pdf");
    const evaluacion = await crearEvaluacion(proyecto.id);
    await citarVersion(evaluacion.id, doc.versionId, "presupuesto.pdf");

    expect(await eliminarDocumento(proyecto.id, doc.id)).toEqual({ archivos: [] });

    const [fila] = await db.select().from(documentos).where(eq(documentos.id, doc.id));
    expect(fila.eliminadoEn).not.toBeNull();
    expect(await db.select().from(versionesDocumento).where(eq(versionesDocumento.documentoId, doc.id))).toHaveLength(1);
    expect(await expedienteVigente(proyecto.id)).toEqual([]);
  });
});
