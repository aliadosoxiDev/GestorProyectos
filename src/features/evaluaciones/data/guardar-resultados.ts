import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_EVALUACION_EN_PROCESO, type EvaluacionVersion, evaluaciones, evaluacionVersiones, proyectos, requisitos, resultadosRequisito, versionesDocumento } from "@/db/schema";
import type { ComprobacionRequisito, ResultadoComprobacion } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import type { ComprobacionConsolidada, SalidaConsolidada } from "../domain/consolidar";

type Consumo = { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number };

/**
 * Las respuestas con la pregunta como era al evaluar: el catálogo se edita en
 * la app. Una respuesta a una comprobación que ya no está en el catálogo se
 * descarta.
 */
function comprobacionesGuardadas(
  catalogo: readonly ComprobacionRequisito[],
  respuestas: readonly ComprobacionConsolidada[],
  corridas: number,
): ResultadoComprobacion[] {
  const porId = new Map(catalogo.map((c) => [c.id, c]));
  return respuestas.flatMap((r) => {
    const c = porId.get(r.id);
    return c
      ? [
          {
            id: c.id,
            pregunta: c.pregunta,
            fuente: c.fuente,
            condicion: c.condicion,
            respuesta: r.respuesta,
            evidencia: r.evidencia,
            votos: corridas > 1 ? r.votos : null,
          },
        ]
      : [];
  });
}

/**
 * Guarda el veredicto consolidado por requisito (con los votos de cada corrida),
 * las versiones de los documentos que leyó, y deja la evaluación esperando revisión.
 * Es idempotente: si el paso de Inngest se reintenta, reemplaza los resultados.
 * Devuelve false, sin guardar nada, si la evaluación se detuvo o ya se revisó.
 */
export async function guardarResultados({
  evaluacionId,
  proyectoId,
  salida,
  modelo,
  omitidos,
  referenciaOmitida,
  usage,
  huella,
  versiones,
}: {
  evaluacionId: string;
  proyectoId: string;
  salida: SalidaConsolidada;
  modelo: string;
  /** Documentos que no cupieron en la llamada y el agente no leyó. */
  omitidos: string[];
  /** Piezas de la biblioteca de referencia que no cupieron en el presupuesto del modelo. */
  referenciaOmitida: string[];
  usage: Consumo;
  /** Huella de los insumos evaluados (`huellaEvaluacion`). */
  huella: string | null;
  /** Versión de cada documento que entró a la evaluación, con su nombre de entonces. */
  versiones: { versionId: string; nombre: string; cobertura?: EvaluacionVersion["cobertura"] }[];
}) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, proyectoId),
    columns: { modalidad: true, opcion: true, fase: true },
  });
  if (!proyecto) throw new Error(`Proyecto ${proyectoId} no existe`);
  const clasificacion = catalogoDe(proyecto);
  if (!clasificacion) throw new Error(`El proyecto ${proyectoId} no tiene clasificación normativa`);

  const catalogo = await db.query.requisitos.findMany({
    columns: { id: true, codigo: true, nombre: true, obligatorio: true, comprobaciones: true },
    where: and(
      eq(requisitos.modalidad, clasificacion.modalidad),
      eq(requisitos.opcion, clasificacion.opcion),
      eq(requisitos.fase, clasificacion.fase),
      eq(requisitos.activo, true),
    ),
  });
  const porCodigo = new Map(catalogo.map((r) => [r.codigo, r]));

  const filas = salida.resultados.flatMap((r) => {
    const requisito = porCodigo.get(r.codigo);
    // El modelo podría devolver un código inexistente: se descarta.
    return requisito
      ? [
          {
            evaluacionId,
            requisitoId: requisito.id,
            // Copia del requisito al evaluar: el catálogo se edita en la app.
            codigo: requisito.codigo,
            nombre: requisito.nombre,
            obligatorio: requisito.obligatorio,
            veredicto: r.veredicto,
            justificacion: r.justificacion,
            documentosSoporte: r.documentosSoporte,
            accionRequerida: r.accionRequerida,
            // Con una sola corrida no hay votación que mostrar.
            votos: salida.corridas > 1 ? r.votos : null,
            discrepancias: r.discrepancias,
            comprobaciones: comprobacionesGuardadas(requisito.comprobaciones, r.comprobaciones, salida.corridas),
          },
        ]
      : [];
  });

  return db.transaction(async (tx) => {
    // Bloquea la fila: quien la detenga a la vez espera, y encuentra la evaluación terminada.
    const [vigente] = await tx
      .select({ id: evaluaciones.id })
      .from(evaluaciones)
      .where(and(eq(evaluaciones.id, evaluacionId), inArray(evaluaciones.estado, [...ESTADOS_EVALUACION_EN_PROCESO, "esperando_revision"])))
      .for("update");
    if (!vigente) return false;
    await tx.delete(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacionId));
    if (filas.length > 0) await tx.insert(resultadosRequisito).values(filas);
    await tx.delete(evaluacionVersiones).where(eq(evaluacionVersiones.evaluacionId, evaluacionId));
    // Un documento borrado mientras corría la evaluación ya no tiene versión que citar.
    const existentes = versiones.length
      ? new Set(
          (
            await tx
              .select({ id: versionesDocumento.id })
              .from(versionesDocumento)
              .where(inArray(versionesDocumento.id, versiones.map((v) => v.versionId)))
          ).map((v) => v.id),
        )
      : new Set<string>();
    // Solo las corridas anteriores al registro de cobertura necesitan comparar por nombre.
    const omitidosSet = new Set(omitidos);
    const leidas = versiones
      .filter((v) => existentes.has(v.versionId))
      .map((v) => ({
        evaluacionId,
        ...v,
        leida: v.cobertura ? ["texto", "archivo", "lotes", "recortado"].includes(v.cobertura) : !omitidosSet.has(v.nombre),
      }));
    if (leidas.length > 0) await tx.insert(evaluacionVersiones).values(leidas);
    await tx
      .update(evaluaciones)
      .set({
        estado: "esperando_revision",
        modelo,
        resumen: salida.resumen,
        // Un código que no está en el catálogo se deja como riesgo general.
        riesgos: salida.riesgos.map((r) => ({ ...r, codigo: r.codigo && porCodigo.has(r.codigo) ? r.codigo : null })),
        corridas: salida.corridas,
        huella,
        cartaSolicitud: salida.cartaSolicitud,
        documentosOmitidos: omitidos,
        referenciaOmitida,
        tokensEntrada: usage.entrada,
        tokensSalida: usage.salida,
        tokensCacheLectura: usage.cacheLectura,
        tokensCacheEscritura: usage.cacheEscritura,
      })
      .where(eq(evaluaciones.id, evaluacionId));
    await tx.update(proyectos).set({ estado: "en_revision" }).where(eq(proyectos.id, proyectoId));
    return true;
  });
}
