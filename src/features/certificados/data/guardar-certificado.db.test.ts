import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { aprobarPlan } from "./aprobar-plan";
import { guardarModalidad } from "./guardar-modalidad";
import { ideaciones, proyectos, type PerfilIdea } from "@/db/schema";
import { codigosEnPdf } from "./codigos-en-pdf";
import { certificados, documentos, textosDocumento, versionesDocumento, type CertificadoRedactado, type FuenteAnexo } from "@/db/schema";
import { guardarRevision } from "./guardar-revision";
import { contenidosParaRevision } from "./contenidos-para-revision";
import { crearDocumentoConVersion, crearProyecto } from "@test/db/fixtures";
import { agregarCertificado } from "./agregar-certificado";
import { archivosDelPaquete } from "./archivos-del-paquete";
import { agregarPropuestos } from "./agregar-propuestos";
import { certificadosSiguen, planSigue } from "./corrida-sigue";
import { descartarCertificado } from "./descartar-certificado";
import { detenerPaquete } from "./detener-paquete";
import { encolarCertificado } from "./encolar-certificado";
import { encolarCertificados } from "./encolar-certificados";
import { encolarPaquete } from "./encolar-paquete";
import { guardarCertificado } from "./guardar-certificado";
import { guardarIdMga } from "./guardar-id-mga";
import { guardarPlanCertificados } from "./guardar-plan-certificados";
import { listarCertificados } from "./listar-certificados";
import { listarPorRedactar } from "./listar-por-redactar";
import { marcarCertificados } from "./marcar-certificados";
import { marcarPlanCertificados } from "./marcar-plan-certificados";
import { obtenerInsumosCertificados } from "./obtener-insumos-certificados";
import { obtenerProyectoCertificados } from "./obtener-proyecto-certificados";
import { prepararCertificados } from "./preparar-certificados";
import { PaqueteDesactualizadoError } from "../domain/ficha-maestra";

const contenido = { membrete: "[Membrete]", numerales: [] } as unknown as CertificadoRedactado;

const archivo = (proyectoId: string, nombre: string) => ({ nombre, storagePath: `${proyectoId}/${nombre}`, mimeType: "application/octet-stream", tamanoBytes: 10 });

const redactado = (proyectoId: string, id: string, sufijo: string) => ({
  proyectoId,
  id,
  documento: archivo(proyectoId, `cert-${sufijo}.docx`),
  contenido,
  pendientes: [{ texto: "Número del decreto", clase: "entidad" as const }],
  fuentes: ["Seguimiento_UNGRD_Sedes.xlsx"],
  modelo: "claude",
  tokensEntrada: 100,
  tokensSalida: 50,
});

const FIJOS = ["afectacion", "unico"];
const PROPUESTOS = ["alcalde", "etnico"];

const anexo: FuenteAnexo = { titulo: "Anexo A", documento: "Seguimiento.xlsx", hoja: null, columnas: [{ titulo: "Sede", origen: "SEDE" }], complemento: null, columnaParaLaEntidad: null };

const plan = (proyectoId: string, sufijo: string) => ({
  proyectoId,
  anexo,
  fichaMaestra: { datos: [], versiones: [], filasAnexo: 306 },
  archivo: archivo(proyectoId, `anexo-${sufijo}.xlsx`),
  resumen: "306 sedes en 12 municipios.",
  avisos: [],
  modelo: "claude",
  tokensEntrada: 10,
  tokensSalida: 5,
});

describe("paquete de certificados contra Postgres", () => {
  it("usa la sugerencia en revisión sin aprobarla y respeta la decisión del equipo", async () => {
    const { id: proyectoId } = await crearProyecto({ estado: "ideacion" });
    await db.update(proyectos).set({ modalidad: null }).where(eq(proyectos.id, proyectoId));
    const perfil = { clasificacion: { modalidad: "oxi_reconstruccion" } } as PerfilIdea;
    await db.insert(ideaciones).values({ proyectoId, estado: "rechazada", perfil });
    expect((await obtenerProyectoCertificados(proyectoId))?.modalidad).toBeNull();
    await db.insert(ideaciones).values({ proyectoId, estado: "esperando_revision", perfil });
    expect(await obtenerProyectoCertificados(proyectoId)).toMatchObject({
      enIdeacion: true, registrada: null, modalidad: "oxi_reconstruccion",
    });
    const insumos = await obtenerInsumosCertificados({ proyectoId });
    expect(insumos).toMatchObject({ proyecto: { modalidad: "oxi_reconstruccion" }, idea: null });
    expect(await guardarModalidad(proyectoId, "oxi_reconstruccion", null)).toBe(true);
    expect((await obtenerInsumosCertificados({ proyectoId }))?.huellaInterna).toBe(insumos?.huellaInterna);
    expect(await guardarModalidad(proyectoId, "oxi_tradicional", null)).toBe(false);
    expect(await guardarModalidad(proyectoId, "oxi_tradicional", "oxi_reconstruccion")).toBe(true);
    expect(await obtenerProyectoCertificados(proyectoId)).toMatchObject({ registrada: "oxi_tradicional", modalidad: "oxi_tradicional" });
    expect((await obtenerInsumosCertificados({ proyectoId }))?.proyecto.modalidad).toBe("oxi_tradicional");
    await db.update(proyectos).set({ estado: "expediente" }).where(eq(proyectos.id, proyectoId));
    expect(await guardarModalidad(proyectoId, "oxi_reconstruccion", "oxi_tradicional")).toBe(false);
  });

  it("deja en cola los fijos y los propuestos, y lo que el equipo quitó no vuelve", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await prepararCertificados({ proyectoId: proyecto.id, fijos: FIJOS, indicaciones: "ID MGA 1897046" });
    await agregarPropuestos({
      proyectoId: proyecto.id,
      filas: [
        { tipo: "alcalde", ambito: "Apía", motivo: "21 sedes." },
        { tipo: "alcalde", ambito: "Balboa", motivo: "9 sedes." },
      ],
      indicaciones: "ID MGA 1897046",
    });
    expect((await listarPorRedactar(proyecto.id)).map((f) => f.tipo).sort()).toEqual(["afectacion", "alcalde", "alcalde", "unico"]);

    const { certificados: lista } = await listarCertificados(proyecto.id);
    const balboa = lista.find((c) => c.ambito === "Balboa")!;
    expect(await descartarCertificado({ proyectoId: proyecto.id, id: balboa.id, descartado: true, tipos: PROPUESTOS })).toBe(true);
    const unico = lista.find((c) => c.tipo === "unico")!;
    expect(await descartarCertificado({ proyectoId: proyecto.id, id: unico.id, descartado: true, tipos: PROPUESTOS })).toBe(false);

    // Al volver a lanzar el paquete, Hugo vuelve a proponer Balboa, pero el equipo lo quitó.
    await prepararCertificados({ proyectoId: proyecto.id, fijos: FIJOS, indicaciones: null });
    await agregarPropuestos({ proyectoId: proyecto.id, filas: [{ tipo: "alcalde", ambito: "Balboa", motivo: "9 sedes." }], indicaciones: null });
    expect((await listarPorRedactar(proyecto.id)).map((f) => f.id)).not.toContain(balboa.id);
    expect(await encolarCertificado({ proyectoId: proyecto.id, id: balboa.id })).toBeNull();
    // Por categoría tampoco entra el quitado, ni nada de otro proyecto.
    expect(await encolarCertificados({ proyectoId: proyecto.id, ids: [balboa.id, unico.id] })).toEqual([{ id: unico.id }]);
    expect(await encolarCertificados({ proyectoId: crypto.randomUUID(), ids: [unico.id] })).toEqual([]);

    // Si el equipo lo agrega, vuelve y queda en cola.
    const devuelto = await agregarCertificado({ proyectoId: proyecto.id, tipo: "alcalde", ambito: "Balboa", indicaciones: null });
    expect(devuelto.id).toBe(balboa.id);
    expect((await listarPorRedactar(proyecto.id)).map((f) => f.id)).toContain(balboa.id);
  });

  it("registra el Word y, al rehacerlo, le agrega una versión nueva, y el anexo del plan queda en el expediente", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await prepararCertificados({ proyectoId: proyecto.id, fijos: FIJOS, indicaciones: "ID MGA 1897046" });
    const { certificados: lista } = await listarCertificados(proyecto.id);
    const afectacion = lista.find((c) => c.tipo === "afectacion")!;

    const primero = await guardarCertificado(redactado(proyecto.id, afectacion.id, "uno"));
    await encolarCertificado({ proyectoId: proyecto.id, id: afectacion.id });
    const segundo = await guardarCertificado(redactado(proyecto.id, afectacion.id, "dos"));
    expect(segundo.versiones).not.toContain(primero.versiones[0]);

    const anexoUno = await guardarPlanCertificados(plan(proyecto.id, "uno"));
    const anexoDos = await guardarPlanCertificados(plan(proyecto.id, "dos"));
    expect(anexoUno.versiones).toHaveLength(1);

    const paquete = await listarCertificados(proyecto.id);
    expect(paquete.certificados.find((c) => c.id === afectacion.id)).toMatchObject({
      estado: "listo",
      pendientes: [{ texto: "Número del decreto", clase: "entidad" as const }],
      documento: { nombre: "cert-dos.docx" },
    });
    expect(paquete.certificados.find((c) => c.tipo === "unico")).toMatchObject({ estado: "pendiente", indicaciones: "ID MGA 1897046", documento: null });
    expect(paquete.plan).toMatchObject({ estado: "listo", resumen: "306 sedes en 12 municipios.", indicaciones: "ID MGA 1897046", anexo: { nombre: "anexo-dos.xlsx" } });

    const [fila] = await db.select().from(certificados).where(eq(certificados.id, afectacion.id));
    const versiones = await db.select().from(versionesDocumento).where(eq(versionesDocumento.documentoId, fila.documentoId!));
    expect(versiones.map((v) => v.numero).sort()).toEqual([1, 2]);
    const docs = await db.select({ id: documentos.id }).from(documentos).where(eq(documentos.proyectoId, proyecto.id));
    expect(docs).toHaveLength(2);
    const insumos = await obtenerInsumosCertificados({ proyectoId: proyecto.id });
    expect(insumos?.documentos).toEqual([]);
    expect(insumos?.plan?.fichaMaestra?.filasAnexo).toBe(306);
    await prepararCertificados({ proyectoId: proyecto.id, fijos: FIJOS, indicaciones: null });
    const nuevo = await obtenerInsumosCertificados({ proyectoId: proyecto.id });
    expect(nuevo?.plan).toMatchObject({ anexo: null, fichaMaestra: null, resumen: null });
    expect(nuevo?.documentos).toEqual([]);
    expect(anexoDos.versiones[0]).not.toBe(anexoUno.versiones[0]);
  });

  it("invalida la revisión al rehacer un Word o cambiar una fuente de la ficha", async () => {
    const { id: proyectoId } = await crearProyecto({ estado: "expediente" });
    const fuente = await crearDocumentoConVersion(proyectoId, "MGA.pdf");
    await prepararCertificados({ proyectoId, fijos: ["unico"], indicaciones: null });
    await guardarPlanCertificados({ ...plan(proyectoId, "base"), fichaMaestra: { datos: [], versiones: [fuente.versionId], fuentes: [fuente.versionId], filasAnexo: 306 } });
    const [{id}] = await listarPorRedactar(proyectoId);
    const { versiones } = await guardarCertificado(redactado(proyectoId, id, "primero"));
    const paquete = await listarCertificados(proyectoId);
    expect(paquete.clave).toBe(versiones[0]);
    expect(await contenidosParaRevision(proyectoId, versiones)).toHaveLength(1);
    await guardarRevision(proyectoId, { clave: versiones[0], hallazgos: ["Revisar MGA"], error: false }, paquete.plan!.updatedAt);
    expect((await listarCertificados(proyectoId)).plan?.revision?.hallazgos).toEqual(["Revisar MGA"]);
    await guardarCertificado(redactado(proyectoId, id, "segundo"));
    expect((await listarCertificados(proyectoId)).plan?.revision).toBeNull();
    // Un archivo que no es fuente se cuenta, pero no bloquea.
    await crearDocumentoConVersion(proyectoId);
    expect(await listarCertificados(proyectoId)).toMatchObject({ desactualizado: false, cambiosExpediente: 1 });
    await expect(obtenerInsumosCertificados({ proyectoId, ids: [id] })).resolves.toBeTruthy();
    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, fuente.id));
    expect((await listarCertificados(proyectoId)).desactualizado).toBe(true);
    await expect(obtenerInsumosCertificados({ proyectoId, ids: [id] })).rejects.toThrow(PaqueteDesactualizadoError);
  });

  it("marca el fallo sin quitar el documento y trae los insumos con el plan y los pedidos", async () => {
    const proyecto = await crearProyecto({ estado: "expediente" });
    await prepararCertificados({ proyectoId: proyecto.id, fijos: ["precios"], indicaciones: "usar el simulador" });
    const { certificados: [precios] } = await listarCertificados(proyecto.id);
    await marcarCertificados({ proyectoId: proyecto.id, ids: [precios.id], estado: "fallido", error: "Sin red" });

    const { certificados: [fila] } = await listarCertificados(proyecto.id);
    expect(fila).toMatchObject({ estado: "fallido", error: "Sin red" });
    expect(await obtenerInsumosCertificados({ proyectoId: proyecto.id, ids: [precios.id] })).toMatchObject({
      plan: { indicaciones: "usar el simulador", anexo: null },
      pedidos: [{ id: precios.id, tipo: "precios", ambito: "", indicaciones: "usar el simulador" }],
      idea: null,
      presupuesto: null,
    });
    expect(await obtenerProyectoCertificados(proyecto.id)).toEqual({ registrada: proyecto.modalidad, enIdeacion: proyecto.estado === "ideacion", modalidad: proyecto.modalidad, municipios: proyecto.municipios, departamento: proyecto.departamento, otrosTerritorios: [], documentos: 0 });
    expect(await obtenerProyectoCertificados(crypto.randomUUID())).toBeUndefined();
  });

  it("detener conserva los listos, y la corrida detenida no guarda ni toca la siguiente", async () => {
    const { id: proyectoId } = await crearProyecto({ estado: "expediente" });
    await prepararCertificados({ proyectoId, fijos: FIJOS, indicaciones: null });
    const filas = await listarPorRedactar(proyectoId);
    const [listo, enCurso] = FIJOS.map((tipo) => filas.find((f) => f.tipo === tipo)!.id);
    const estados = async () => new Map((await listarCertificados(proyectoId)).certificados.map((c) => [c.id, c.estado]));

    const delPlan = (await marcarPlanCertificados({ proyectoId, estado: "redactando" }))!;
    const vieja = (await marcarCertificados({ proyectoId, ids: [listo, enCurso], estado: "redactando" }))!;
    await guardarCertificado({ ...redactado(proyectoId, listo, "listo"), corrida: vieja });
    expect(await certificadosSiguen({ proyectoId, ids: [enCurso], corrida: vieja })).toBe(true);
    expect(await planSigue({ proyectoId, corrida: delPlan })).toBe(true);

    expect(await detenerPaquete(proyectoId)).toBe(true);
    expect(await detenerPaquete(proyectoId)).toBe(false);
    expect(await estados()).toEqual(new Map([[listo, "listo"], [enCurso, "fallido"]]));
    expect(await planSigue({ proyectoId, corrida: delPlan })).toBe(false);
    expect(await marcarPlanCertificados({ proyectoId, estado: "redactando" })).toBeNull();
    await expect(guardarPlanCertificados({ ...plan(proyectoId, "tarde"), corrida: delPlan })).rejects.toThrow("se detuvo");
    expect(await marcarCertificados({ proyectoId, ids: [enCurso], estado: "redactando" })).toBeNull();

    await encolarCertificado({ proyectoId, id: enCurso });
    await new Promise((r) => setTimeout(r, 5));
    const nueva = (await marcarCertificados({ proyectoId, ids: [enCurso], estado: "redactando" }))!;
    expect(await certificadosSiguen({ proyectoId, ids: [enCurso], corrida: vieja })).toBe(false);
    await expect(guardarCertificado({ ...redactado(proyectoId, enCurso, "tarde"), corrida: vieja })).rejects.toThrow("se detuvo");
    expect((await estados()).get(enCurso)).toBe("redactando");
    await guardarCertificado({ ...redactado(proyectoId, enCurso, "nueva"), corrida: nueva });
    expect((await estados()).get(enCurso)).toBe("listo");
  });

  it("trae para el zip el Word actual de cada documento activo y el anexo, sin los quitados", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await prepararCertificados({ proyectoId: proyecto.id, fijos: FIJOS, indicaciones: null });
    await agregarPropuestos({ proyectoId: proyecto.id, filas: [{ tipo: "alcalde", ambito: "Apía", motivo: "21 sedes." }, { tipo: "alcalde", ambito: "Balboa", motivo: "9 sedes." }], indicaciones: null });
    await guardarPlanCertificados(plan(proyecto.id, "zip"));
    const filas = await db.select({ id: certificados.id, tipo: certificados.tipo, ambito: certificados.ambito }).from(certificados).where(eq(certificados.proyectoId, proyecto.id));
    const id = (tipo: string, ambito = "") => filas.find((f) => f.tipo === tipo && f.ambito === ambito)!.id;
    await guardarCertificado(redactado(proyecto.id, id("afectacion"), "afectacion"));
    await guardarCertificado(redactado(proyecto.id, id("alcalde", "Apía"), "apia"));
    await guardarCertificado(redactado(proyecto.id, id("alcalde", "Balboa"), "balboa"));
    await descartarCertificado({ proyectoId: proyecto.id, id: id("alcalde", "Balboa"), descartado: true, tipos: PROPUESTOS });

    const paquete = await archivosDelPaquete(proyecto.id);
    expect(paquete?.archivos.map((a) => [a.tipo, a.ambito, a.storagePath]).sort()).toEqual([
      ["afectacion", "", `${proyecto.id}/cert-afectacion.docx`],
      ["alcalde", "Apía", `${proyecto.id}/cert-apia.docx`],
    ]);
    expect(paquete?.anexo).toEqual({ nombre: `anexo-zip.xlsx`, storagePath: `${proyecto.id}/anexo-zip.xlsx` });
    expect(paquete?.bloqueos.length).toBeGreaterThan(0);
    await encolarCertificado({ proyectoId: proyecto.id, id: id("afectacion") });
    await marcarCertificados({ proyectoId: proyecto.id, ids: [id("afectacion")], estado: "fallido" });
    expect((await archivosDelPaquete(proyecto.id))?.archivos.map(a => a.tipo)).toEqual(["alcalde"]);
    await guardarPlanCertificados({ ...plan(proyecto.id, "sin-anexo"), anexo: null, archivo: null });
    expect((await archivosDelPaquete(proyecto.id))?.anexo).toBeNull();
    expect(await archivosDelPaquete(crypto.randomUUID())).toBeNull();
  });
});

it("lee códigos completos en el PDF indicado y bloquea el ZIP al retirar esa fuente", async () => {
  const { id: proyectoId } = await crearProyecto();
  const fuente = await crearDocumentoConVersion(proyectoId);
  await db.insert(textosDocumento).values({
    versionId: fuente.versionId, version: 1, estado: "texto",
    texto: "DANE 166045000023, sede 166045000023. Identificador distinto 11660450000234.",
  });
  const { documentos: inventario } = (await obtenerInsumosCertificados({ proyectoId }))!;
  const pdf = await codigosEnPdf(inventario);
  expect(pdf).toMatchObject([{ versionId: fuente.versionId, legible: true, codigos: ["166045000023"] }]);
  await prepararCertificados({ proyectoId, fijos: ["afectacion", "planeacion", "precios", "unico"], indicaciones: null });
  await guardarPlanCertificados({
    ...plan(proyectoId, "control"),
    fichaMaestra: { datos: [{ campo: "ID MGA", valor: "123", fuente: "MGA.pdf", ubicacion: "", versionId: null }], versiones: [fuente.versionId], fuentes: [fuente.versionId], filasAnexo: 1,
      seleccion: { propuestas: [], aprobadas: [], exclusiones: "No aplican otros documentos." }, control: { municipios: [], departamental: false, errores: [] } },
  });
  for (const { id, tipo } of await listarPorRedactar(proyectoId)) await guardarCertificado(redactado(proyectoId, id, tipo));
  const paquete = await listarCertificados(proyectoId);
  expect(paquete.control.bloqueos).toHaveLength(1);
  await guardarRevision(proyectoId, { clave: paquete.clave!, hallazgos: [], error: false, bloqueos: [] }, paquete.plan!.updatedAt);
  expect((await archivosDelPaquete(proyectoId))?.bloqueos).toEqual([]);
  await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, fuente.id));
  expect((await archivosDelPaquete(proyectoId))?.bloqueos.length).toBeGreaterThan(0);
});

it("espera la confirmación, encola una sola vez y detecta cambios internos sin modificar archivos", async () => {
  const { id: proyectoId } = await crearProyecto();
  await prepararCertificados({ proyectoId, fijos: [], indicaciones: null, soloPlan: true });
  const { huellaInterna } = (await obtenerInsumosCertificados({ proyectoId }))!;
  await guardarPlanCertificados({ ...plan(proyectoId, "propuesta"),
    fichaMaestra: { datos: [], versiones: [], filasAnexo: 1, huellaInterna, seleccion: { propuestas: [] } } });
  const { plan: anterior } = await listarCertificados(proyectoId);
  expect(await listarPorRedactar(proyectoId)).toEqual([]);
  const ficha = { ...anterior!.fichaMaestra!, seleccion: { propuestas: [], aprobadas: [] } };
  const confirmar = () => aprobarPlan(proyectoId, anterior!.updatedAt, ficha, [{ tipo: "afectacion", ambito: "", motivo: "Fijo" }]);
  const ids = await confirmar();
  expect(ids).toHaveLength(1);
  await expect(confirmar()).rejects.toThrow(/cambió/);
  expect((await listarCertificados(proyectoId)).desactualizado).toBe(false);
  await db.update(proyectos).set({ nombre: "Proyecto cambiado" }).where(eq(proyectos.id, proyectoId));
  expect((await listarCertificados(proyectoId)).desactualizado).toBe(true);
  await expect(obtenerInsumosCertificados({ proyectoId, ids: [ids[0].id] })).rejects.toThrow(PaqueteDesactualizadoError);
});

it("suma el cambio a un documento o a todo el paquete sin tocar los quitados ni otra propuesta", async () => {
  const { id: proyectoId } = await crearProyecto({ estado: "expediente" });
  await prepararCertificados({ proyectoId, fijos: FIJOS, indicaciones: "Firma la gobernadora" });
  await agregarPropuestos({ proyectoId, filas: [{ tipo: "alcalde", ambito: "Balboa", motivo: "9 sedes." }], indicaciones: null });
  await guardarPlanCertificados(plan(proyectoId, "cambio"));
  const leer = async () => {
    const paquete = await listarCertificados(proyectoId);
    return { plan: paquete.plan!, de: (tipo: string) => paquete.certificados.find((c) => c.tipo === tipo)! };
  };
  const antes = await leer();
  await descartarCertificado({ proyectoId, id: antes.de("alcalde").id, descartado: true, tipos: PROPUESTOS });

  await encolarCertificado({ proyectoId, id: antes.de("unico").id, cambio: "Firma el encargado" });
  expect((await leer()).de("unico").indicaciones).toBe("Firma la gobernadora\nFirma el encargado");
  expect((await leer()).de("afectacion").indicaciones).toBe("Firma la gobernadora");

  const filas = await encolarPaquete({ proyectoId, actualizado: antes.plan.updatedAt, cambio: "Usa el decreto 12" });
  expect(filas).toHaveLength(2);
  const despues = await leer();
  expect(despues.plan.indicaciones).toBe("Firma la gobernadora\nUsa el decreto 12");
  expect(despues.de("unico").indicaciones).toBe("Firma la gobernadora\nFirma el encargado\nUsa el decreto 12");
  expect(despues.de("alcalde")).toMatchObject({ descartado: true, indicaciones: null });

  await expect(encolarPaquete({ proyectoId, actualizado: antes.plan.updatedAt, cambio: "Tarde" })).rejects.toThrow(/cambió/);
  // El plan que se acaba de leer sirve para el siguiente cambio: la fecha no pierde precisión.
  await expect(encolarPaquete({ proyectoId, actualizado: despues.plan.updatedAt, fichaMaestra: { ...despues.plan.fichaMaestra!, filasAnexo: 7 } })).resolves.toHaveLength(2);
  expect((await leer()).plan.fichaMaestra?.filasAnexo).toBe(7);
});

it("toma el ID MGA de la ficha del proyecto en la página y al redactar", async () => {
  const { id: proyectoId } = await crearProyecto({ estado: "expediente" });
  await db.update(proyectos).set({ idMga: "1897046" }).where(eq(proyectos.id, proyectoId));
  await prepararCertificados({ proyectoId, fijos: [], indicaciones: null, soloPlan: true });
  const { huellaInterna } = (await obtenerInsumosCertificados({ proyectoId }))!;
  await guardarPlanCertificados({ ...plan(proyectoId, "id"), fichaMaestra: { datos: [], versiones: [], filasAnexo: 1, huellaInterna, seleccion: { propuestas: [], aprobadas: [] } } });
  const id = [expect.objectContaining({ campo: "ID MGA", valor: "1897046" })];
  const paquete = await listarCertificados(proyectoId);
  expect(paquete.plan?.fichaMaestra?.datos).toEqual(id);
  expect(paquete.control.bloqueos.join()).not.toMatch(/ID MGA/);
  expect((await obtenerInsumosCertificados({ proyectoId }))?.plan?.fichaMaestra?.datos).toEqual(id);
});

it("mover el código del BPIN al ID MGA no cambia la huella, y el que se escribe en el paquete queda en el proyecto", async () => {
  const { id: proyectoId } = await crearProyecto({ estado: "expediente" });
  const huella = async () => (await obtenerInsumosCertificados({ proyectoId }))!.huellaInterna;
  await db.update(proyectos).set({ bpin: "1897046" }).where(eq(proyectos.id, proyectoId));
  const antes = await huella();
  await db.update(proyectos).set({ bpin: null, idMga: "1897046" }).where(eq(proyectos.id, proyectoId));
  expect(await huella()).toBe(antes);
  expect(await guardarIdMga(proyectoId, "999")).toBeNull();
  await db.update(proyectos).set({ idMga: null }).where(eq(proyectos.id, proyectoId));
  expect(await guardarIdMga(proyectoId, "1897046")).toBe(antes);
});
