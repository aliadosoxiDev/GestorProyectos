import "server-only";
import type { FilePart, TextPart } from "ai";
import type { Proyecto } from "@/db/schema";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { lineasIdentidad } from "@/features/proyectos/domain/identidad";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { nombreTipologia } from "@/features/catalogos/tipologias";
import { entradasExpediente } from "@/features/expediente/server/textos-expediente";
import { obtenerIndice } from "@/features/referencia/server/indice";
import {
  nombreReferencia,
  partesDeReferencia,
  seleccionarReferencia,
  type DocumentoReferencia,
  type IndiceReferencia,
} from "@/features/referencia/server/referencia";
import { CACHE, CACHE_1H, presupuestoExpediente } from "@/lib/ai/models";
import { partesDeExpediente } from "@/lib/ai/partes-documento";
import { textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { textoModelo } from "@/features/mga/texto-agentes";
import { descargarDocumento } from "@/lib/storage";
import type { InsumosFormulacion } from "../data/obtener-insumos-formulacion";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { cifrasAnteriores, recordatorioAlcance, textoAlcanceFormulacion } from "../domain/alcance-documento";
import { capituloPorId } from "../domain/capitulos";
import { MARCADORES, VISTAS, vistasDisponibles } from "../vistas";

/** Sin modalidad elegida se parte de la primera línea de trabajo de Aliados Oxi. */
const MODALIDAD_POR_DEFECTO = "oxi_reconstruccion" as const;

/** El proyecto como lo leen el formulador y el validador: identidad y clasificación normativa. */
export function textoProyecto(p: Proyecto): string {
  const clasificacion = [
    p.modalidad && `Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}`,
    p.opcion && `Opción de vinculación: ${OPCIONES_VINCULACION[p.opcion].nombre}`,
    p.fase && `Fase de presentación: ${FASES_PROYECTO[p.fase].nombre}`,
    p.lineaInversion && `Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}`,
    p.tipoIntervencion && `Tipo de intervención: ${TIPOS_INTERVENCION[p.tipoIntervencion].nombre}`,
    nombreTipologia(p.tipologia) && `Tipología del Anexo 1: ${nombreTipologia(p.tipologia)}`,
  ].filter(Boolean);
  return [
    "=== FICHA DEL PROYECTO ===",
    ...lineasIdentidad(p),
    `Necesidad o problema que atiende, según el equipo: ${p.descripcion?.trim() || "no la escribieron"}`,
    clasificacion.length > 0 ? `Clasificación normativa:\n${clasificacion.map((c) => `- ${c}`).join("\n")}` : "Clasificación normativa: sin elegir.",
  ].join("\n");
}

/**
 * El presupuesto y el cronograma de Estructuración. Las tablas de los dos
 * capítulos y la duración las pone el código (ver `conVistas`): el modelo
 * escribe el texto alrededor con las mismas cifras.
 */
export function textoPresupuestoFormulacion({ proyecto, idea, presupuesto }: Pick<InsumosFormulacion, "proyecto" | "idea" | "presupuesto">): string {
  if (!presupuesto) {
    return "=== PRESUPUESTO Y CRONOGRAMA DE ESTRUCTURACIÓN ===\nNo se han armado. Toma el presupuesto y el cronograma del expediente si los trae, y si no, deja los valores por confirmar.";
  }
  return [
    "=== PRESUPUESTO Y CRONOGRAMA DE ESTRUCTURACIÓN ===",
    "Los armó Aliados Oxi y son los que se radican: el total, el valor de cada componente, la estructura de costos y la duración del documento son estos, en todos los capítulos. Los componentes son los productos del proyecto: usa sus nombres en la alternativa, la cadena de valor y los resultados.",
    "Las tablas de los capítulos presupuesto y cronograma las pone el código con estos datos, después del texto que escribas en el capítulo: no escribas tablas en esos dos capítulos y no repitas en prosa cada fila. La duración del proyecto también la fija el cronograma.",
    textoPresupuesto({ ...presupuesto, opcion: proyecto.opcion, fase: proyecto.fase, tipologia: proyecto.tipologia, costoEstimado: idea?.costoEstimado?.rango ?? null }),
  ].join("\n");
}

/**
 * El modelo MGA, que es la fuente de verdad del proyecto, con las tablas que
 * pone el código y los marcadores de cifras (ver `vistas.ts`). El formulador
 * escribe la prosa sobre él.
 */
export function textoModeloFormulacion({ datos }: Pick<InsumosFormulacion, "datos">): string {
  const vistas = vistasDisponibles(datos).filter((v) => v !== "presupuesto" && v !== "cronograma");
  const marcadores = Object.entries(MARCADORES).map(([nombre, que]) => `- {{${nombre}}}: ${que}`);
  return [
    textoModelo(datos.modelo, [], datos.modelo && datos.presupuesto ? costosDeCadena(datos.modelo, datos.presupuesto) : null),
    datos.modelo
      ? "El modelo MGA es el proyecto como datos y manda sobre la idea y el expediente, pero no sobre el alcance confirmado: el problema, las causas, los efectos, los objetivos, la población, los sitios y la cadena de valor del documento son estos, con los mismos textos salvo las sedes, los municipios y las cantidades que el alcance cambie. El árbol de problemas, el objetivo general y los objetivos específicos del documento los pone el código desde aquí: entrega los árboles iguales a los del modelo, con esa misma salvedad. Los ids entre corchetes son del sistema: no los copies al documento."
      : "",
    vistas.length > 0
      ? `Tablas que pone el código con el modelo, después del texto que escribas en su capítulo (no escribas tablas en esos capítulos ni repitas cada fila en prosa):\n${vistas.map((v) => `- ${capituloPorId(VISTAS[v].capitulo)?.titulo ?? VISTAS[v].capitulo}: ${VISTAS[v].nombre}`).join("\n")}`
      : "",
    `=== CIFRAS MARCADAS ===\nEstas cifras no las escribes: pon el marcador tal cual y el código pone el valor vigente del modelo o del presupuesto, o "por confirmar" si falta. Así el documento dice lo mismo que el modelo aunque cambie después. No pongas ningún otro marcador.\n${marcadores.join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** La idea aprobada y la evaluación del expediente, que fijan el hilo del documento. */
function textoAntecedentes({ idea, evaluacion }: Pick<InsumosFormulacion, "idea" | "evaluacion">): string {
  const partes: string[] = [];
  partes.push(
    idea
      ? `=== IDEA APROBADA EN IDEACIÓN ===\nEl equipo aprobó este perfil. Es el hilo del documento: problema, causas, objetivos y alternativa salen de aquí, salvo que el expediente traiga datos más precisos. Los marcadores [1], [2] en los textos apuntan a su posición en fuentes: no copies esos corchetes al documento técnico.\n${JSON.stringify(idea, null, 2)}`
      : "=== IDEA APROBADA EN IDEACIÓN ===\nEl proyecto llegó con expediente y no pasó por ideación. El problema, los objetivos y la alternativa salen del expediente (MGA, documento técnico o estudios de la entidad).",
  );
  if (evaluacion) {
    const pendientes = evaluacion.resultados.map((r) => `- ${r.codigo} ${r.nombre} (${r.veredicto}): ${r.justificacion}`);
    const riesgos = evaluacion.riesgos.map((r) => `- ${r.severidad ? `[${r.severidad}] ` : ""}${r.descripcion}`);
    partes.push(
      [
        "=== EVALUACIÓN DEL EXPEDIENTE (aprobada en Estructuración) ===",
        evaluacion.resumen ?? "",
        evaluacion.comentarioRevision ? `Comentario de quien la aprobó: ${evaluacion.comentarioRevision}` : "",
        pendientes.length > 0 ? `Requisitos que no se cumplen del todo:\n${pendientes.join("\n")}` : "Todos los requisitos se cumplen.",
        riesgos.length > 0 ? `Riesgos que detectó el evaluador:\n${riesgos.join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  } else {
    partes.push("=== EVALUACIÓN DEL EXPEDIENTE ===\nNo hay una evaluación aprobada.");
  }
  return partes.join("\n\n");
}

export type ContextoFormulacion = {
  /** Biblioteca, expediente y antecedentes, con puntos de caché. Igual para todas las llamadas de un agente. */
  partes: Array<TextPart | FilePart>;
  omitidos: string[];
  /** El alcance en dos líneas, para repetirlo junto a la tarea. Null si el equipo no lo ha confirmado. */
  recordatorio: string | null;
};

/**
 * Lo que comparten todas las llamadas del formulador (o del validador): la
 * biblioteca de referencia (normativa, plantillas y el ejemplo de documento
 * técnico), el expediente y los antecedentes. Va primero y con caché: cada
 * grupo de capítulos lo relee a una décima parte del precio.
 *
 * Los binarios del expediente se descargan aquí: debe llamarse dentro del
 * mismo paso de Inngest que llama al modelo.
 */
export async function contextoFormulacion(
  insumos: InsumosFormulacion,
  { proporcionReferencia }: { proporcionReferencia: number },
): Promise<ContextoFormulacion> {
  const { proyecto, alcance } = insumos;
  const anteriores = alcance ? cifrasAnteriores({ proyecto, idea: insumos.idea, modelo: insumos.datos.modelo }, alcance) : [];
  const presupuesto = await presupuestoExpediente();
  const seleccion = seleccionarReferencia(await obtenerIndice(), {
    uso: "formulador",
    modalidad: proyecto.modalidad ?? MODALIDAD_POR_DEFECTO,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    linea: proyecto.lineaInversion,
    maxTokens: Math.floor(presupuesto.maxTokens * proporcionReferencia),
  });
  const referencia = await partesDeReferencia(seleccion);
  referencia.at(-1)!.providerOptions = CACHE_1H;

  const entradas = await entradasExpediente(insumos.documentos, descargarDocumento);
  const { partes: expediente, omitidos } =
    entradas.length > 0
      ? await partesDeExpediente(entradas, { ...presupuesto, maxTokens: presupuesto.maxTokens - seleccion.tokens }, "una formulación")
      : { partes: [], omitidos: [] };

  return {
    partes: [
      ...referencia,
      {
        type: "text",
        text:
          entradas.length > 0
            ? "=== EXPEDIENTE DEL PROYECTO ===\nLos soportes que reunió el equipo. Son la fuente de los datos del documento: cítalos por su nombre exacto."
            : "=== EXPEDIENTE DEL PROYECTO ===\nNo hay documentos en el expediente.",
      },
      ...expediente,
      {
        type: "text",
        text: [textoProyecto(proyecto), textoAntecedentes(insumos), textoPresupuestoFormulacion(insumos), textoModeloFormulacion(insumos), alcance && textoAlcanceFormulacion(alcance, anteriores)].filter(Boolean).join("\n\n"),
        providerOptions: CACHE,
      },
    ],
    omitidos,
    recordatorio: alcance && recordatorioAlcance(alcance, anteriores),
  };
}

/** Documentos de la biblioteca que una tabla no puede citar como fuente de sus datos. */
const TIPOS_NO_CITABLES = new Set<DocumentoReferencia["tipo"]>(["ejemplo", "plantilla"]);

/**
 * Lo que una tabla del documento puede citar como fuente: los documentos del
 * expediente, el alcance confirmado, las fuentes de la idea aprobada y la normativa de la biblioteca.
 * Ver `revisarFuentes`.
 *
 * Los ejemplos y las plantillas no cuentan: los ejemplos traen cifras de otro
 * proyecto, y una tabla armada sobre una plantilla es elaboración propia.
 */
export function fuentesConocidas(
  { documentos, idea, alcance }: Pick<InsumosFormulacion, "documentos" | "idea" | "alcance">,
  indice: IndiceReferencia,
): string[] {
  return [
    ...documentos.map((d) => d.nombre),
    ...(alcance ? [DOCUMENTO_ALCANCE] : []),
    ...(idea?.fuentes ?? []).flatMap((f) => [f.titulo, f.url, f.documento].filter((x): x is string => Boolean(x))),
    ...indice.documentos.filter((d) => !TIPOS_NO_CITABLES.has(d.tipo)).flatMap((d) => [d.titulo, nombreReferencia(d)]),
  ];
}
