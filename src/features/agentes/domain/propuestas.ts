import type { AccionFase, AccionMensajeFase } from "@/db/schema";

/**
 * Las acciones que Hugo no lanza solo: deja una tarjeta de propuesta en su
 * respuesta y una persona la confirma en el hilo. Son el trabajo largo y caro
 * (idear, armar el presupuesto, preparar los certificados, redactar el documento) y los compromisos (aprobar y
 * declarar listo). Evaluar el expediente es barato y se lanza al terminar la
 * respuesta si el equipo lo pidió.
 */
const CON_TARJETA: ReadonlySet<AccionFase> = new Set(["idear", "aprobar_idea", "armar_presupuesto", "preparar_certificados", "redactar", "aprobar_evaluacion", "aprobar_documento", "declarar_listo"]);

export const vaConTarjeta = (tipo: AccionFase) => CON_TARJETA.has(tipo);

/** Los compromisos: los confirma siempre una persona y no son trabajo que corra aparte. */
export const esCompromiso = (tipo: AccionFase) =>
  tipo === "aprobar_idea" || tipo === "aprobar_evaluacion" || tipo === "aprobar_documento" || tipo === "declarar_listo";

/** Hugo la propuso y nadie la ha confirmado. */
export const esperaConfirmacion = (accion: AccionMensajeFase | null | undefined): boolean => accion?.confirmacion === null;

/** La lanza el turno de Hugo al guardar la respuesta: no lleva tarjeta y todavía no se lanzó. La de tarjeta la lanza quien la confirma. */
export const seLanzaAlGuardar = (accion: AccionMensajeFase | null | undefined): boolean =>
  accion?.lanzada === null && accion.confirmacion === undefined;

/**
 * La propuesta con lo que la persona corrigió en la tarjeta. Las indicaciones
 * que escribió Hugo se conservan y las correcciones van al final, dichas como
 * las que mandan: el ideador lee las indicaciones, no la tabla.
 */
export function conCorrecciones(accion: AccionMensajeFase, correcciones: readonly { fila: number; valor: string }[]): AccionMensajeFase {
  const nuevos = new Map(correcciones.map((c) => [c.fila, c.valor]));
  const cambios = accion.cambios?.map((c, i) => {
    const valor = nuevos.get(i);
    return valor === undefined || valor === c.despues ? c : { ...c, despues: valor, propuesto: c.despues };
  });
  const corregidos = cambios?.filter((c) => c.propuesto !== undefined) ?? [];
  if (corregidos.length === 0) return accion;
  const lista = corregidos.map((c) => `- ${c.dato}: ${c.despues} (no ${c.propuesto})`).join("\n");
  return {
    ...accion,
    cambios,
    indicaciones: [accion.indicaciones, `CORRECCIONES DEL EQUIPO AL CONFIRMAR. Mandan sobre todo lo anterior:\n${lista}`].filter(Boolean).join("\n\n"),
  };
}

/** Cómo se ve la tarjeta de cada propuesta en el hilo. */
export const TARJETA_PROPUESTA: Record<
  AccionFase,
  {
    titulo: string;
    /** Qué pasa al confirmar, en una frase. */
    efecto: string;
    /** El botón de confirmar. */
    confirmar: string;
    /** Lo que queda escrito en el compositor al tocar Ajustar. */
    ajustar: string;
  }
> = {
  idear: {
    titulo: "Preparar la idea",
    efecto: "Lee el expediente, arma el perfil de la idea y lo pasa por el validador. Si hay una idea en revisión, queda con ajustes pedidos y la nueva parte de ella. Tarda varios minutos.",
    confirmar: "Idear",
    ajustar: "Antes de idear, ajusta estas indicaciones: ",
  },
  aprobar_idea: {
    titulo: "Aprobar la idea",
    efecto: "La idea queda aprobada con la ficha como está ahora y Hugo empieza a llenar los formatos. Después se pasa a Estructuración.",
    confirmar: "Aprobar idea",
    ajustar: "Antes de aprobar la idea, ",
  },
  evaluar: {
    titulo: "Evaluar el expediente",
    efecto: "Contrasta el expediente con los requisitos del catálogo. Tarda unos minutos.",
    confirmar: "Evaluar",
    ajustar: "Antes de evaluar, ten en cuenta esto: ",
  },
  armar_presupuesto: {
    titulo: "Armar el presupuesto y el cronograma",
    efecto: "Arma el presupuesto y el cronograma con el expediente y la idea aprobada. Lo que el equipo corrigió a mano se conserva. Tarda unos minutos.",
    confirmar: "Armar presupuesto",
    ajustar: "Antes de armar el presupuesto, ajusta esto: ",
  },
  preparar_certificados: {
    titulo: "Preparar los certificados",
    efecto: "Arma el anexo del proyecto y propone qué certificados y solicitudes de cotización van. Si ya había una propuesta, la reemplaza. Los Word se redactan cuando confirmes la lista en la carpeta Certificados. Tarda unos minutos.",
    confirmar: "Preparar propuesta",
    ajustar: "Antes de preparar los certificados, ten en cuenta esto: ",
  },
  redactar: {
    titulo: "Redactar el documento técnico",
    efecto: "Redacta una versión nueva, la pasa por el validador y arma el PDF. Si hay un documento en revisión, queda con ajustes pedidos y la nueva parte de él. Tarda varios minutos.",
    confirmar: "Redactar",
    ajustar: "Antes de redactar, ajusta estas indicaciones: ",
  },
  aprobar_evaluacion: {
    titulo: "Aprobar la evaluación",
    efecto: "La evaluación queda aprobada y el proyecto pasa a Formulación.",
    confirmar: "Aprobar y pasar a formulación",
    ajustar: "Antes de aprobar la evaluación, ",
  },
  aprobar_documento: {
    titulo: "Aprobar el documento técnico",
    efecto: "El documento queda aprobado tal como está en el PDF. El proyecto sigue en Formulación hasta que lo declaren listo.",
    confirmar: "Aprobar documento",
    ajustar: "Antes de aprobar el documento, ",
  },
  declarar_listo: {
    titulo: "Declarar listo para radicar",
    efecto: "El proyecto pasa a listo para radicar. Se revisan otra vez los controles de radicación.",
    confirmar: "Declarar listo",
    ajustar: "Antes de declararlo listo, ",
  },
};
