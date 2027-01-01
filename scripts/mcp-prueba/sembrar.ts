import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  archivosDrive, evaluaciones, evaluacionVersiones, formulaciones, ideaciones, presupuestos, proyectos, requisitos, resultadosRequisito,
  type ComprobacionRequisito, type Requisito, type ResultadoComprobacion,
} from "@/db/schema";
import { accionPorComprobaciones } from "@/features/evaluaciones/domain/comprobaciones";
import { crearDocumento } from "@/features/expediente/data/crear-documento";
import { guardarTextoDocumento } from "@/features/expediente/data/guardar-texto-documento";
import { vincularCarpetaDrive } from "@/features/expediente/data/vincular-carpeta-drive";
import { indexarTexto } from "@/features/expediente/server/indexar-texto";
import { guardarModeloMga } from "@/features/mga/data/guardar-modelo-mga";
import { extraerTexto, huellaArchivo, VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { rutaDocumento, subirArchivo } from "@/lib/storage";
import { bytesDe, type ArchivoCaso } from "./archivos";
import type { Caso } from "./caso";
import { mundo } from "./simulado/mundo";

/** Lo que un pedido necesita distinto: armar el presupuesto pide un proyecto que no lo tenga. */
export type Variante = { sinPresupuesto?: boolean };

async function guardarArchivo(proyectoId: string, archivo: ArchivoCaso, origen: "manual" | "drive") {
  const { bytes, mimeType } = await bytesDe(archivo);
  const storagePath = rutaDocumento(proyectoId, archivo.nombre);
  await subirArchivo(storagePath, bytes, mimeType);
  const sha256 = huellaArchivo(bytes);
  const { id, versionId } = await crearDocumento({
    proyectoId, nombre: archivo.nombre, storagePath, mimeType, tamanoBytes: bytes.length, sha256, subidoPor: mundo.usuarioId, origen,
  });
  const extraido = await extraerTexto({ nombre: archivo.nombre, mimeType, contenido: bytes });
  if (!extraido.texto) throw new Error(`No se pudo leer ${archivo.nombre}.`);
  await guardarTextoDocumento({ versionId, sha256, version: VERSION_EXTRACCION, ...extraido });
  await indexarTexto(versionId, extraido.texto);
  return { id, versionId, nombre: archivo.nombre };
}

/** El catálogo real de la modalidad del proyecto, el mismo de `pnpm db:seed`. */
async function cargarCatalogo({ modalidad, opcion, fase }: Caso["proyecto"]): Promise<Requisito[]> {
  const nombre = modalidad === "oxi_reconstruccion" ? `${modalidad}-${fase}` : `${modalidad}-${opcion}-${fase}`;
  const { requisitos: lista } = JSON.parse(await readFile(path.join(process.cwd(), "contenido/requisitos", `${nombre}.json`), "utf8"));
  await db.insert(requisitos).values(lista.map((r: object, i: number) => ({ ...r, modalidad, opcion, fase, orden: i + 1 }))).onConflictDoNothing();
  return db.select().from(requisitos).where(and(eq(requisitos.modalidad, modalidad!), eq(requisitos.opcion, opcion!), eq(requisitos.fase, fase!)));
}

async function sembrarEvaluacion(caso: Caso, proyectoId: string, documentos: { versionId: string; nombre: string }[]) {
  const catalogo = await cargarCatalogo(caso.proyecto);
  const [evaluacion] = await db
    .insert(evaluaciones)
    .values({ proyectoId, estado: "esperando_revision", modelo: "prueba", resumen: "Hugo revisó el expediente completo. Faltan soportes que expiden terceros.", finalizadaEn: new Date() })
    .returning();
  await db.insert(evaluacionVersiones).values(documentos.map(({ versionId, nombre }) => ({ evaluacionId: evaluacion.id, versionId, nombre, leida: true, cobertura: "texto" as const })));
  for (const r of catalogo) {
    const propio = caso.requisitos.find((x) => x.codigo === r.codigo);
    const comprobaciones: ResultadoComprobacion[] = (propio?.comprobaciones ?? []).map((c, i) => ({
      id: `${r.codigo}.${i + 1}`, pregunta: c.pregunta, fuente: "Lista de verificación", condicion: c.condicion ?? null, respuesta: c.hugo, evidencia: c.evidencia, votos: null,
    }));
    if (comprobaciones.length > 0) {
      const deCatalogo: ComprobacionRequisito[] = comprobaciones.map(({ id, pregunta, fuente, condicion }) => ({ id, pregunta, fuente, condicion, tipologias: [] }));
      await db.update(requisitos).set({ comprobaciones: deCatalogo }).where(eq(requisitos.id, r.id));
    }
    await db.insert(resultadosRequisito).values({
      evaluacionId: evaluacion.id, requisitoId: r.id, codigo: r.codigo, nombre: r.nombre, obligatorio: r.obligatorio,
      veredicto: propio?.hugo ?? (r.obligatorio ? "no_cumple" : "no_aplica"),
      justificacion: propio?.justificacion ?? (r.obligatorio ? "El soporte todavía no está en el expediente." : "No aplica a este proyecto."),
      documentosSoporte: propio?.soportes ?? [],
      accionRequerida: propio?.falta ?? (comprobaciones.length > 0 ? accionPorComprobaciones(comprobaciones.filter((c) => c.respuesta === "no")) : null),
      comprobaciones,
    });
  }
}

/** Crea el proyecto con todo lo que Hugo dejó hecho y devuelve su id. */
export async function sembrar(caso: Caso, { sinPresupuesto }: Variante = {}): Promise<string> {
  if (!mundo.usuarioId) {
    mundo.usuarioId = randomUUID();
    await db.execute(sql`insert into auth.users (id) values (${mundo.usuarioId})`);
  }
  const [{ id: proyectoId }] = await db.insert(proyectos).values({ ...caso.proyecto, creadoPor: mundo.usuarioId }).returning({ id: proyectos.id });

  const documentos = [];
  for (const archivo of caso.archivos) documentos.push(await guardarArchivo(proyectoId, archivo, "manual"));

  const validacion = { pasa: true, resumen: "Sin observaciones graves.", observaciones: [] };
  await db.insert(ideaciones).values({ proyectoId, estado: "aprobada", perfil: caso.idea, validacion, modelo: "prueba", finalizadaEn: new Date() });
  await sembrarEvaluacion(caso, proyectoId, documentos);
  if (!sinPresupuesto) await db.insert(presupuestos).values({ proyectoId, estado: "listo", version: 1, presupuesto: caso.presupuesto, cronograma: caso.cronograma });
  await guardarModeloMga({ proyectoId, modelo: caso.modelo, actualizadoPor: null, version: 0, fuentes: { ideacionId: null, formulacionId: null, presupuestoVersion: null } });
  await db.insert(formulaciones).values({
    proyectoId, estado: "esperando_revision", modelo: "prueba", validacion,
    documento: { nombreCorto: caso.proyecto.nombreCorto!, duracionMeses: null, capitulos: caso.capitulos, arbolProblemas: null, arbolObjetivos: null, vacios: [] },
  });

  // La carpeta de Drive: lo que ya se copió no hace falta listarlo, lo nuevo espera la copia.
  const carpetaId = `carpeta-${proyectoId}`;
  await vincularCarpetaDrive({ proyectoId, carpetaId, nombre: `Expediente ${caso.proyecto.nombreCorto}`, vinculadaPor: mundo.usuarioId });
  const archivos = await Promise.all(
    caso.enDrive.map(async (a) => {
      const { bytes, mimeType } = await bytesDe(a);
      return { id: `drive-${a.nombre}`, ruta: a.nombre, mimeType, version: "1", md5: null, tamano: bytes.length };
    }),
  );
  const copiar = async () => {
    for (const archivo of caso.enDrive) {
      const archivoId = `drive-${archivo.nombre}`;
      const ya = await db.select().from(archivosDrive).where(and(eq(archivosDrive.proyectoId, proyectoId), eq(archivosDrive.archivoId, archivoId)));
      if (ya.length > 0) continue;
      const { id } = await guardarArchivo(proyectoId, archivo, "drive");
      await db.insert(archivosDrive).values({ proyectoId, documentoId: id, archivoId, ruta: archivo.nombre, versionDrive: "1" });
    }
  };
  mundo.carpetas.set(carpetaId, { archivos, copiar });
  return proyectoId;
}
