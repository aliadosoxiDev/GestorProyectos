import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { expedienteVigente } from "@/db/expediente";
import { archivosDrive, carpetasDrive, documentos, formatosLlenados } from "@/db/schema";
import { citarVersion, crearDocumentoConVersion, crearEvaluacion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { copiandoPorPrimeraVez, planSincronizacion } from "../domain/drive";
import { actualizarArchivosDrive } from "./actualizar-archivos-drive";
import { cambiarEstadoCarpetaDrive } from "./cambiar-estado-carpeta-drive";
import { decidirEliminadoEnOrigen } from "./decidir-eliminado-en-origen";
import { desvincularCarpetaDrive } from "./desvincular-carpeta-drive";
import { eliminarDocumento } from "./eliminar-documento";
import { listarArchivosDrive } from "./listar-archivos-drive";
import { listarCarpetasDriveActivas } from "./listar-carpetas-drive-activas";
import { obtenerCarpetaDrive } from "./obtener-carpeta-drive";
import { quitarComprobacionDrive } from "./quitar-comprobacion-drive";
import { registrarArchivoDrive } from "./registrar-archivo-drive";
import { terminarSincronizacionDrive } from "./terminar-sincronizacion-drive";
import { vincularCarpetaDrive } from "./vincular-carpeta-drive";

async function proyectoConCarpeta() {
  const proyecto = await crearProyecto();
  await vincularCarpetaDrive({ proyectoId: proyecto.id, carpetaId: "carpeta-123", nombre: "Expediente", vinculadaPor: await crearUsuario() });
  return proyecto;
}

const descarga = (proyectoId: string, archivoId: string, cambios: Partial<Parameters<typeof registrarArchivoDrive>[0]> = {}) => ({
  proyectoId,
  carpetaId: "carpeta-123",
  archivoId,
  ruta: `Estudios/${archivoId}.pdf`,
  nombre: `Estudios/${archivoId}.pdf`,
  versionDrive: "1",
  md5: "m1",
  storagePath: `${proyectoId}/${crypto.randomUUID()}.pdf`,
  mimeType: "application/pdf",
  tamanoBytes: 10,
  sha256: "s1",
  ...cambios,
});

describe("carpeta de Google Drive contra Postgres", () => {
  it("una carpeta por proyecto", async () => {
    const proyecto = await proyectoConCarpeta();
    expect(await vincularCarpetaDrive({ proyectoId: proyecto.id, carpetaId: "otra", nombre: "Otra", vinculadaPor: await crearUsuario() })).toBeNull();
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ carpetaId: "carpeta-123", estado: "activa", documentos: 0 });
  });

  it("copia un archivo nuevo, no duplica en un reintento y crea versión solo si cambió el contenido", async () => {
    const proyecto = await proyectoConCarpeta();

    const primero = await registrarArchivoDrive(descarga(proyecto.id, "a"));
    const reintento = await registrarArchivoDrive(descarga(proyecto.id, "a"));
    const cambio = await registrarArchivoDrive(descarga(proyecto.id, "a", { versionDrive: "2", sha256: "s2", ruta: "a.pdf", nombre: "a.pdf" }));

    expect(primero).toMatchObject({ igual: false });
    expect(reintento).toMatchObject({ igual: true });
    expect(cambio).toMatchObject({ igual: false });
    const [doc] = await expedienteVigente(proyecto.id);
    expect(doc).toMatchObject({ nombre: "a.pdf", origen: "drive", numero: 2 });
    expect(await listarArchivosDrive(proyecto.id)).toMatchObject([{ archivoId: "a", ruta: "a.pdf", versionDrive: "2", vigente: true }]);
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ documentos: 1 });
  });

  it("lo que el equipo quita del expediente no se vuelve a traer", async () => {
    const proyecto = await proyectoConCarpeta();
    const evaluacion = await crearEvaluacion(proyecto.id);
    await registrarArchivoDrive(descarga(proyecto.id, "borrado"));
    const citado = await registrarArchivoDrive(descarga(proyecto.id, "citado"));
    if ("descartado" in citado) throw new Error("no se copió");
    await citarVersion(evaluacion.id, citado.versionId);

    for (const d of await expedienteVigente(proyecto.id)) await eliminarDocumento(proyecto.id, d.id);

    const copiados = await listarArchivosDrive(proyecto.id);
    expect(copiados.map((c) => [c.archivoId, c.documentoId === null, c.vigente]).sort()).toEqual([
      ["borrado", true, false],
      ["citado", false, false],
    ]);
    const enDrive = ["borrado", "citado"].map((id) => ({ id, ruta: `${id}.pdf`, mimeType: "application/pdf", version: "9", md5: "x", tamano: 1 }));
    expect(planSincronizacion(enDrive, copiados)).toMatchObject({ nuevos: [], cambiados: [], desaparecidos: [] });
    expect(await registrarArchivoDrive(descarga(proyecto.id, "borrado", { sha256: "s9" }))).toEqual({ descartado: true });
  });

  it("un archivo borrado y vuelto a subir entra como versión del mismo documento", async () => {
    const proyecto = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(proyecto.id, "viejo", { ruta: "p.pdf", nombre: "p.pdf" }));
    const [antes] = await expedienteVigente(proyecto.id);
    await actualizarArchivosDrive({ proyectoId: proyecto.id, metadatos: [], desaparecidos: ["viejo"], reaparecidos: [] });

    const subido = descarga(proyecto.id, "nuevo", { ruta: "p.pdf", nombre: "p.pdf", sha256: "s2", md5: "m2", reemplazaA: "viejo" });
    expect(await registrarArchivoDrive(subido)).toMatchObject({ igual: false });
    expect(await registrarArchivoDrive(subido)).toMatchObject({ igual: true });

    expect(await expedienteVigente(proyecto.id)).toMatchObject([{ id: antes.id, numero: 2 }]);
    expect(await listarArchivosDrive(proyecto.id)).toMatchObject([{ archivoId: "nuevo", estado: "activo", documentoId: antes.id }]);
  });

  it("enlaza el archivo que el equipo ya había subido a mano en vez de duplicarlo", async () => {
    const proyecto = await proyectoConCarpeta();
    const { id } = await crearDocumentoConVersion(proyecto.id, "a.pdf", "s1");
    await crearDocumentoConVersion(proyecto.id, "otro.pdf", "s-otro");

    expect(await registrarArchivoDrive(descarga(proyecto.id, "a"))).toMatchObject({ igual: true });
    expect(await expedienteVigente(proyecto.id)).toHaveLength(2);
    expect(await registrarArchivoDrive(descarga(proyecto.id, "a", { versionDrive: "2", sha256: "s2" }))).toMatchObject({ igual: false });

    const vigentes = await expedienteVigente(proyecto.id);
    expect(vigentes.find((d) => d.id === id)).toMatchObject({ nombre: "Estudios/a.pdf", origen: "drive", numero: 2 });
    expect(vigentes.find((d) => d.id !== id)).toMatchObject({ nombre: "otro.pdf", origen: "manual" });
  });

  it("volver a vincular la carpeta después de conservar los documentos no los duplica", async () => {
    const proyecto = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(proyecto.id, "a"));
    const [antes] = await expedienteVigente(proyecto.id);
    await desvincularCarpetaDrive(proyecto.id, { conservar: true });
    await vincularCarpetaDrive({ proyectoId: proyecto.id, carpetaId: "carpeta-123", nombre: "Expediente", vinculadaPor: await crearUsuario() });

    expect(await registrarArchivoDrive(descarga(proyecto.id, "a"))).toMatchObject({ igual: true });
    expect(await expedienteVigente(proyecto.id)).toMatchObject([{ id: antes.id, origen: "drive", numero: 1 }]);
  });

  it("no toma el documento que escribió Hugo ni uno que el equipo quitó", async () => {
    const proyecto = await proyectoConCarpeta();
    const deHugo = await crearDocumentoConVersion(proyecto.id, "formato.pdf", "s1");
    await db.insert(formatosLlenados).values({ proyectoId: proyecto.id, formato: "carta", documentoId: deHugo.id });
    expect(await registrarArchivoDrive(descarga(proyecto.id, "a"))).toMatchObject({ igual: false });
    expect((await expedienteVigente(proyecto.id)).find((d) => d.id === deHugo.id)).toMatchObject({ origen: "manual", nombre: "formato.pdf" });

    const otro = await proyectoConCarpeta();
    const quitado = await crearDocumentoConVersion(otro.id, "a.pdf", "s1");
    await citarVersion((await crearEvaluacion(otro.id)).id, quitado.versionId);
    await eliminarDocumento(otro.id, quitado.id);
    expect(await registrarArchivoDrive(descarga(otro.id, "a"))).toMatchObject({ igual: false });
  });

  it("si el equipo ya quitó el documento anterior, el vuelto a subir entra como nuevo", async () => {
    const proyecto = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(proyecto.id, "viejo"));
    const [antes] = await expedienteVigente(proyecto.id);
    await eliminarDocumento(proyecto.id, antes.id);
    expect(await registrarArchivoDrive(descarga(proyecto.id, "nuevo", { reemplazaA: "viejo" }))).toMatchObject({ igual: false });
    expect(await expedienteVigente(proyecto.id)).toMatchObject([{ numero: 1 }]);
  });

  it("descarta lo que termina de bajar después de desvincular o cambiar la carpeta", async () => {
    const proyecto = await proyectoConCarpeta();
    await desvincularCarpetaDrive(proyecto.id, { conservar: false });
    expect(await registrarArchivoDrive(descarga(proyecto.id, "tarde"))).toEqual({ descartado: true });

    await vincularCarpetaDrive({ proyectoId: proyecto.id, carpetaId: "otra", nombre: "Otra", vinculadaPor: await crearUsuario() });
    expect(await registrarArchivoDrive(descarga(proyecto.id, "tarde"))).toEqual({ descartado: true });
    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [] }, "carpeta-123");
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ carpetaId: "otra", ultimaSincronizacion: null });
    expect(await expedienteVigente(proyecto.id)).toEqual([]);
  });

  it("desvincular mientras entran archivos no deja documentos sueltos", async () => {
    const proyecto = await proyectoConCarpeta();
    await Promise.all([
      ...["a", "b", "c", "d"].map((id) => registrarArchivoDrive(descarga(proyecto.id, id))),
      desvincularCarpetaDrive(proyecto.id, { conservar: false }),
    ]);
    expect(await expedienteVigente(proyecto.id)).toEqual([]);
    expect(await listarArchivosDrive(proyecto.id)).toEqual([]);
  });

  it("la revisión programada incluye las carpetas sin acceso, pero no las pausadas", async () => {
    const [sinAcceso, pausada] = [await proyectoConCarpeta(), await proyectoConCarpeta()];
    await terminarSincronizacionDrive(sinAcceso.id, { error: "Sin acceso", sinAcceso: true });
    await db.update(carpetasDrive).set({ estado: "pausada" }).where(eq(carpetasDrive.proyectoId, pausada.id));
    const ids = (await listarCarpetasDriveActivas()).map((c) => c.proyectoId);
    expect(ids).toContain(sinAcceso.id);
    expect(ids).not.toContain(pausada.id);
  });

  it("marca, reactiva y resuelve los archivos que desaparecen de la carpeta", async () => {
    const proyecto = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(proyecto.id, "conservar"));
    await registrarArchivoDrive(descarga(proyecto.id, "quitar"));
    await registrarArchivoDrive(descarga(proyecto.id, "vuelve"));
    const docs = new Map((await expedienteVigente(proyecto.id)).map((d) => [d.nombre, d.id]));

    await actualizarArchivosDrive({ proyectoId: proyecto.id, metadatos: [], desaparecidos: ["conservar", "quitar", "vuelve"], reaparecidos: [] });
    await actualizarArchivosDrive({ proyectoId: proyecto.id, metadatos: [], desaparecidos: [], reaparecidos: ["vuelve"] });

    expect(await decidirEliminadoEnOrigen(proyecto.id, docs.get("Estudios/vuelve.pdf")!, { conservar: true })).toBeNull();
    expect(await decidirEliminadoEnOrigen(proyecto.id, docs.get("Estudios/conservar.pdf")!, { conservar: true })).toEqual([]);
    expect(await decidirEliminadoEnOrigen(proyecto.id, docs.get("Estudios/quitar.pdf")!, { conservar: false })).toHaveLength(1);

    const vigentes = await expedienteVigente(proyecto.id);
    expect(vigentes.map((d) => [d.nombre, d.origen]).sort()).toEqual([
      ["Estudios/conservar.pdf", "manual"],
      ["Estudios/vuelve.pdf", "drive"],
    ]);
  });

  it("renombra sin crear versión", async () => {
    const proyecto = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(proyecto.id, "a"));
    const [doc] = await expedienteVigente(proyecto.id);

    await actualizarArchivosDrive({
      proyectoId: proyecto.id,
      metadatos: [{ archivoId: "a", documentoId: doc.id, ruta: "Final/a.pdf", nombre: "Final/a.pdf", versionDrive: "3" }],
      desaparecidos: [],
      reaparecidos: [],
    });

    expect(await expedienteVigente(proyecto.id)).toMatchObject([{ id: doc.id, nombre: "Final/a.pdf", numero: 1 }]);
  });

  it("al perder el acceso la marca sin_acceso, y la siguiente que termina bien la reactiva sin despausar", async () => {
    const proyecto = await proyectoConCarpeta();
    await terminarSincronizacionDrive(proyecto.id, { error: "Sin acceso", sinAcceso: true });
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ estado: "sin_acceso", ultimoError: "Sin acceso" });

    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [{ ruta: "video.mp4", motivo: "Tipo de archivo no admitido" }] });
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ estado: "activa", ultimoError: null, omitidos: [{ ruta: "video.mp4" }] });

    await db.update(carpetasDrive).set({ estado: "pausada" }).where(eq(carpetasDrive.proyectoId, proyecto.id));
    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [] });
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ estado: "pausada" });
  });

  it("reanudar borra el error anterior y pausar lo conserva", async () => {
    const proyecto = await proyectoConCarpeta();
    await terminarSincronizacionDrive(proyecto.id, { error: "Falló", sinAcceso: false });
    await cambiarEstadoCarpetaDrive(proyecto.id, "pausada");
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ estado: "pausada", ultimoError: "Falló" });
    await cambiarEstadoCarpetaDrive(proyecto.id, "activa");
    expect(await obtenerCarpetaDrive(proyecto.id)).toMatchObject({ estado: "activa", ultimoError: null });
  });

  it("una tanda de una carpeta grande no la da por copiada", async () => {
    const proyecto = await proyectoConCarpeta();
    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [], faltan: 276 }, "carpeta-123");
    const aMedias = await obtenerCarpetaDrive(proyecto.id);
    expect(aMedias).toMatchObject({ ultimaSincronizacion: null, omitidos: [{ porCopiar: 276 }] });
    expect(copiandoPorPrimeraVez(aMedias)).toBe(true);

    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [], faltan: 0 }, "carpeta-123");
    const completa = await obtenerCarpetaDrive(proyecto.id);
    expect(completa).toMatchObject({ ultimaSincronizacion: expect.any(Date), omitidos: [] });
    expect(copiandoPorPrimeraVez(completa)).toBe(false);
  });

  it("quitar el aviso de comprobación conserva los omitidos, su orden y la fecha del cambio", async () => {
    const proyecto = await proyectoConCarpeta();
    const omitido = (ruta: string) => ({ ruta, motivo: "Tipo de archivo no admitido" });
    const comprobando = { ruta: "", motivo: "", comprobando: { archivos: 1, hasta: new Date().toISOString() } };
    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [omitido("b.mp4"), comprobando, omitido("a.mp4")] });
    const antes = await obtenerCarpetaDrive(proyecto.id);

    await quitarComprobacionDrive(proyecto.id, "otra");
    expect((await obtenerCarpetaDrive(proyecto.id))?.omitidos).toHaveLength(3);
    await quitarComprobacionDrive(proyecto.id, "carpeta-123");
    const despues = await obtenerCarpetaDrive(proyecto.id);
    expect(despues?.omitidos).toEqual([omitido("b.mp4"), omitido("a.mp4")]);
    expect(despues?.updatedAt).toEqual(antes?.updatedAt);

    await terminarSincronizacionDrive(proyecto.id, { error: null, omitidos: [comprobando] });
    await quitarComprobacionDrive(proyecto.id, "carpeta-123");
    expect((await obtenerCarpetaDrive(proyecto.id))?.omitidos).toEqual([]);
  });

  it("desvincular conserva los documentos como manuales o los quita", async () => {
    const conservar = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(conservar.id, "a"));
    expect(await desvincularCarpetaDrive(conservar.id, { conservar: true })).toEqual([]);
    expect(await expedienteVigente(conservar.id)).toMatchObject([{ origen: "manual" }]);
    expect(await db.select().from(archivosDrive).where(eq(archivosDrive.proyectoId, conservar.id))).toEqual([]);
    expect(await obtenerCarpetaDrive(conservar.id)).toBeNull();

    const quitar = await proyectoConCarpeta();
    await registrarArchivoDrive(descarga(quitar.id, "b"));
    expect(await desvincularCarpetaDrive(quitar.id, { conservar: false })).toHaveLength(1);
    expect(await db.select().from(documentos).where(eq(documentos.proyectoId, quitar.id))).toEqual([]);

    expect(await desvincularCarpetaDrive(quitar.id, { conservar: true })).toBeNull();
  });
});
