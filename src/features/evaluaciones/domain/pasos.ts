import type { EstadoEvaluacion, EtapaRequisito, Veredicto } from "@/db/schema";
import { cambiosDesdeEvaluacion, hayCambios, type CambiosExpediente, type DocumentoVigente } from "./cambios-expediente";
import { evaluacionEnProceso } from "./estados";
import { veredictoEnEtapa, type ContextoExigencia, type VeredictoEnEtapa } from "./exigencia";

/** Cómo se ve un paso del flujo: listo, en el que está la persona, por venir o con algo que atender. */
export type EstadoPaso = "hecho" | "actual" | "pendiente" | "alerta";

export type IdPaso = "expediente" | "presupuesto" | "evaluacion" | "revision";

export type Paso = { id: IdPaso; numero: number; titulo: string; detalle: string; estado: EstadoPaso };

type Cumplimiento = {
  cumplen: number;
  parciales: number;
  faltan: number;
  noAplica: number;
  /** Lo que falta de requisitos que todavía no se exigen (ver `exigencia.ts`). */
  pendientes: number;
  evaluables: number;
  porcentaje: number | null;
};

/**
 * Conteo por veredicto. El porcentaje usa como base solo los requisitos que
 * aplican y ya se exigen: un pendiente no cuenta en contra.
 */
export function cumplimientoDe(resultados: readonly { veredicto: VeredictoEnEtapa }[]): Cumplimiento {
  const conteo = (v: VeredictoEnEtapa) => resultados.filter((r) => r.veredicto === v).length;
  const cumplen = conteo("cumple");
  const parciales = conteo("parcial");
  const faltan = conteo("no_cumple");
  const evaluables = cumplen + parciales + faltan;
  return {
    cumplen,
    parciales,
    faltan,
    noAplica: conteo("no_aplica"),
    pendientes: conteo("pendiente"),
    evaluables,
    porcentaje: evaluables > 0 ? Math.round((cumplen / evaluables) * 100) : null,
  };
}

type Entrada = {
  documentos: readonly (DocumentoVigente & { createdAt: Date; versionCreadaEn: Date })[];
  evaluacion?: {
    estado: EstadoEvaluacion;
    createdAt: Date;
    resultados: readonly {
      codigo: string;
      veredicto: Veredicto;
      documentosSoporte: readonly string[];
      requisito?: { exigibleDesde: EtapaRequisito };
    }[];
    /** Versiones que leyó. Vacío en las evaluaciones anteriores a las versiones. */
    versiones: readonly { versionId: string; nombre: string; version: { documentoId: string } }[];
  };
  /** Etapa y origen del proyecto. Sin él, el cumplimiento cuenta todo como exigible. */
  contexto?: ContextoExigencia;
};

/**
 * Qué cambió en el expediente desde la última evaluación terminada. Null si no
 * hay una o si es anterior a las versiones y no se sabe qué leyó.
 */
export function cambiosDeLaEvaluacion({ documentos, evaluacion }: Entrada): CambiosExpediente | null {
  if (!evaluacion || evaluacionEnProceso(evaluacion.estado) || evaluacion.estado === "fallida") return null;
  if (evaluacion.versiones.length === 0) return null;
  return cambiosDesdeEvaluacion({
    evaluadas: evaluacion.versiones.map((v) => ({ versionId: v.versionId, nombre: v.nombre, documentoId: v.version.documentoId })),
    vigentes: documentos,
    resultados: evaluacion.resultados,
  });
}

/**
 * El expediente cambió desde la última evaluación terminada: su resultado no
 * lo tuvo en cuenta. Con las versiones que leyó se compara documento por
 * documento. En las evaluaciones anteriores, por fechas: un documento o una
 * versión creados después de pedirla.
 */
export function evaluacionDesactualizada(entrada: Entrada) {
  const { documentos, evaluacion } = entrada;
  if (!evaluacion || evaluacionEnProceso(evaluacion.estado) || evaluacion.estado === "fallida") return false;
  const cambios = cambiosDeLaEvaluacion(entrada);
  if (cambios) return hayCambios(cambios);
  return documentos.some((d) => d.createdAt > evaluacion.createdAt || d.versionCreadaEn > evaluacion.createdAt);
}

/** Los tres pasos del expediente (subir, evaluar con IA, revisar) y en cuál va el proyecto. */
export function pasosDelProyecto(entrada: Entrada): [Paso, Paso, Paso] {
  const { documentos, evaluacion } = entrada;
  const n = documentos.length;
  const rechazada = evaluacion?.estado === "rechazada";

  const expediente: Paso = {
    id: "expediente",
    numero: 1,
    titulo: "Expediente",
    ...(n === 0
      ? { estado: "actual", detalle: "Sube los soportes" }
      : rechazada
        ? { estado: "actual", detalle: "Ajusta los soportes" }
        : { estado: "hecho", detalle: n === 1 ? "1 documento" : `${n} documentos` }),
  };

  const evaluacionPaso: Paso = {
    id: "evaluacion",
    numero: 2,
    titulo: "Evaluación",
    ...(!evaluacion
      ? n > 0
        ? { estado: "actual", detalle: "Lista para ejecutar" }
        : { estado: "pendiente", detalle: "Requiere documentos" }
      : evaluacionEnProceso(evaluacion.estado)
        ? { estado: "actual", detalle: "En proceso" }
        : evaluacion.estado === "fallida"
          ? { estado: "alerta", detalle: "No terminó, vuelve a ejecutarla" }
          : evaluacionDesactualizada(entrada)
            ? { estado: "alerta", detalle: "El expediente cambió" }
            : {
                estado: "hecho",
                detalle: detalleCumplimiento(
                  cumplimientoDe(
                    evaluacion.resultados.map((r) => ({
                      veredicto: r.requisito && entrada.contexto ? veredictoEnEtapa(r.veredicto, r.requisito.exigibleDesde, entrada.contexto) : r.veredicto,
                    })),
                  ),
                ),
              }),
  };

  const revision: Paso = {
    id: "revision",
    numero: 3,
    titulo: "Revisión humana",
    ...(evaluacion?.estado === "esperando_revision"
      ? { estado: "actual", detalle: "Espera tu decisión" }
      : evaluacion?.estado === "aprobada"
        ? { estado: "hecho", detalle: "Aprobada" }
        : rechazada
          ? { estado: "alerta", detalle: "Rechazada" }
          : { estado: "pendiente", detalle: "Después de la evaluación" }),
  };

  return [expediente, evaluacionPaso, revision];
}

function detalleCumplimiento({ porcentaje }: Cumplimiento) {
  return porcentaje === null ? "Sin requisitos aplicables" : `${porcentaje}% de cumplimiento`;
}
