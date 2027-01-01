import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { cambiosAlcance, documentos, evaluaciones, formulaciones, hilos, ideaciones, mensajesFase, modelosMga, presupuestos, proyectos, resultadosRequisito } from "@/db/schema";
import { calcularPresupuesto } from "@/features/presupuesto/domain/calculo";
import { listarCarpeta } from "@/lib/storage";
import { mundo } from "./simulado/mundo";

/** Cómo quedó el proyecto en la base y en el almacén. Con esto se juzga un pedido, no con lo que dice el modelo. */
export async function fotografiar(proyectoId: string) {
  const [[proyecto], [evaluacion], [presupuesto], [modelo], [formulacion], [idea], docs, mensajes, alcance, generados] = await Promise.all([
    db.select().from(proyectos).where(eq(proyectos.id, proyectoId)),
    db.select().from(evaluaciones).where(eq(evaluaciones.proyectoId, proyectoId)).orderBy(desc(evaluaciones.createdAt)),
    db.select().from(presupuestos).where(eq(presupuestos.proyectoId, proyectoId)),
    db.select().from(modelosMga).where(eq(modelosMga.proyectoId, proyectoId)),
    db.select().from(formulaciones).where(eq(formulaciones.proyectoId, proyectoId)).orderBy(desc(formulaciones.createdAt)),
    db.select().from(ideaciones).where(eq(ideaciones.proyectoId, proyectoId)).orderBy(desc(ideaciones.createdAt)),
    db.select({ nombre: documentos.nombre }).from(documentos).where(eq(documentos.proyectoId, proyectoId)).orderBy(asc(documentos.nombre)),
    db.select({ de: mensajesFase.de, texto: mensajesFase.texto }).from(mensajesFase).innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId)).where(eq(hilos.proyectoId, proyectoId)).orderBy(asc(mensajesFase.createdAt)),
    db.select().from(cambiosAlcance).where(eq(cambiosAlcance.proyectoId, proyectoId)),
    listarCarpeta(`${proyectoId}/generados`),
  ]);
  const resultados = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id)).orderBy(asc(resultadosRequisito.codigo));
  const p = presupuesto?.presupuesto ?? null;
  return {
    estados: { proyecto: proyecto.estado, evaluacion: evaluacion.estado, documento: formulacion.estado, idea: idea.estado },
    requisitos: Object.fromEntries(resultados.map((r) => [r.codigo, { veredicto: r.veredicto, respuestas: r.comprobaciones.map((c) => c.respuesta), justificacion: r.justificacion }])),
    presupuesto: p && {
      version: presupuesto.version, total: calcularPresupuesto(p).total,
      partidas: p.componentes.flatMap((c) => c.partidas.map((x) => ({ concepto: x.concepto, cantidad: x.cantidad, valorUnitario: x.valorUnitario, aplicaIva: x.aplicaIva, llevaAiu: x.llevaAiu ?? false, flete: x.flete, precio: x.fuentePrecio?.referencia, soporteCantidad: x.fuenteCantidad?.referencia }))),
      aiu: p.aiu, gerencia: p.gerencia, interventoria: p.interventoria, polizas: p.polizas, fiducia: p.encargoFiduciario,
    },
    cronograma: presupuesto?.cronograma?.actividades.map(({ nombre, inicio, semanas }) => ({ nombre, inicio, semanas })) ?? null,
    modelo: { version: modelo.version, objetivo: modelo.modelo.identificacion.poblacion.objetivo, afectada: modelo.modelo.identificacion.poblacion.afectada },
    capitulos: Object.fromEntries((formulacion.documento?.capitulos ?? []).map((c) => [c.id, c.bloques.map((b) => (b.tipo === "parrafo" ? b.texto : JSON.stringify(b))).join("\n")])),
    documentos: docs.map((d) => d.nombre),
    generados: generados.archivos.map((a) => a.ruta),
    chats: mensajes,
    alcance: alcance.map(({ estado, motivo }) => ({ estado, motivo })),
    eventos: mundo.eventos.map((e) => e.name),
  };
}
export type Foto = Awaited<ReturnType<typeof fotografiar>>;
