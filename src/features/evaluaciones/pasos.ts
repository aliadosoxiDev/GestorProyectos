import type { EstadoEvaluacion, Veredicto } from "@/db/schema";
import { evaluacionEnProceso } from "./estados";

/** Cómo se ve un paso del flujo: listo, en el que está la persona, por venir o con algo que atender. */
export type EstadoPaso = "hecho" | "actual" | "pendiente" | "alerta";

export type IdPaso = "expediente" | "presupuesto" | "evaluacion" | "revision";

export type Paso = { id: IdPaso; numero: number; titulo: string; detalle: string; estado: EstadoPaso };

type Cumplimiento = { cumplen: number; parciales: number; faltan: number; noAplica: number; evaluables: number; porcentaje: number | null };

/** Conteo por veredicto. El porcentaje usa como base solo los requisitos que aplican. */
export function cumplimientoDe(resultados: readonly { veredicto: Veredicto }[]): Cumplimiento {
  const conteo = (v: Veredicto) => resultados.filter((r) => r.veredicto === v).length;
  const cumplen = conteo("cumple");
  const parciales = conteo("parcial");
  const faltan = conteo("no_cumple");
  const evaluables = cumplen + parciales + faltan;
  return {
    cumplen,
    parciales,
    faltan,
    noAplica: conteo("no_aplica"),
    evaluables,
    porcentaje: evaluables > 0 ? Math.round((cumplen / evaluables) * 100) : null,
  };
}

type Entrada = {
  documentos: readonly { createdAt: Date }[];
  evaluacion?: { estado: EstadoEvaluacion; createdAt: Date; resultados: readonly { veredicto: Veredicto }[] };
};

/**
 * Hay documentos subidos después de pedir la última evaluación terminada: su
 * resultado no los tuvo en cuenta.
 */
export function evaluacionDesactualizada({ documentos, evaluacion }: Entrada) {
  if (!evaluacion || evaluacionEnProceso(evaluacion.estado) || evaluacion.estado === "fallida") return false;
  return documentos.some((d) => d.createdAt > evaluacion.createdAt);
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
          ? { estado: "alerta", detalle: "Falló, vuelve a ejecutarla" }
          : evaluacionDesactualizada(entrada)
            ? { estado: "alerta", detalle: "Hay documentos nuevos" }
            : { estado: "hecho", detalle: detalleCumplimiento(cumplimientoDe(evaluacion.resultados)) }),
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
