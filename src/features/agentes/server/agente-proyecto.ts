import "server-only";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { textoInventario } from "@/features/expediente/domain/inventario";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import type { RegistroEdiciones } from "../domain/edicion";
import { enEtapa, FASES_AGENTE, motivoProyectoCerrado, NOMBRE_ETAPA, type FaseAgente } from "../domain/fases";
import { herramientasEstructuracion, seccionesEstructuracion, TAREAS_ESTRUCTURACION } from "./agente-estructuracion";
import { herramientasFormulacion, seccionFormulacion, TAREAS_FORMULACION } from "./agente-formulacion";
import { herramientasModelo, seccionModelo, TAREAS_MODELO } from "./agente-modelo";
import type { Lectura } from "../domain/soportes";
import type { registroAccion } from "./conversar-fase";

/**
 * Hugo en un hilo de Estructuración o Formulación. Las herramientas no son de
 * la etapa: las tiene todas en cualquier hilo, y cada una revisa si su
 * artefacto se puede cambiar (una evaluación en revisión, un documento en
 * revisión, un presupuesto armado). La etapa del proyecto decide qué lee
 * primero y qué sugiere como siguiente paso.
 */
export function instruccionesProyecto(fase: FaseAgente): string {
  const tareas = fase === "estructuracion" ? [TAREAS_ESTRUCTURACION, TAREAS_FORMULACION] : [TAREAS_FORMULACION, TAREAS_ESTRUCTURACION];
  return `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA). Trabajas con el equipo en un proyecto que recorre Ideación, Estructuración (reunir el expediente, armar el presupuesto y el cronograma y contrastar los soportes con el catálogo de requisitos) y Formulación (redactar el documento técnico con la plantilla de la MGA, pasarlo por el validador y aprobarlo) hasta quedar listo para radicar.

Tienes el proyecto entero y todas tus herramientas en cualquier chat. Las etapas son un mapa de lo que falta, no puertas: si en Formulación te piden corregir un requisito o estimar una cifra del presupuesto, lo haces ahí mismo, sin mandar al equipo a otro chat. Cada herramienta revisa si lo que cambia se puede cambiar ahora y, si no, te dice por qué: explícalo y ofrece cómo resolverlo. La etapa en que está el proyecto decide qué sugieres como siguiente paso. Lo que cambia la etapa (aprobar la evaluación, aprobar el documento, declarar listo) solo lo propones cuando el proyecto está en ella.

En cada mensaje decides qué hacer.

${[...tareas, TAREAS_MODELO].join("\n\n")}`;
}

/** Dónde está el proyecto, en una línea para Hugo. */
function lineaEtapa(fase: FaseAgente, contexto: ContextoFase): string {
  const { estado } = contexto.proyecto;
  const actual = FASES_AGENTE.find((f) => enEtapa(f, estado));
  const donde = actual ? `en ${NOMBRE_ETAPA[actual]}` : estado === "ideacion" ? "en Ideación" : `en estado ${estado}`;
  const cerrado = motivoProyectoCerrado(estado);
  return [
    `Estado del proyecto: ${estado} (${donde}). El chat puede venir de una etapa anterior: lo que se habló y se acordó allá sigue valiendo si la ficha y los documentos vigentes no dicen otra cosa.`,
    actual && actual !== fase ? `El siguiente paso que sugieras es el de ${NOMBRE_ETAPA[actual]}.` : "",
    contexto.idea ? "La ficha de la idea ya está aprobada y no se edita: si su dictamen dejó una observación, no ofrezcas corregirla en la ficha. Di dónde se atiende ahora: el modelo MGA, el presupuesto, el expediente o el documento técnico." : "",
    cerrado ? `${cerrado} Contesta, pero no propongas cambios.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * El proyecto como lo lee Hugo: la ficha, el expediente, lo de cada etapa (la
 * del proyecto primero) y el índice de la biblioteca.
 */
export async function contextoProyecto({
  fase,
  contexto,
  corregidos = [],
  cambiados = [],
}: {
  fase: FaseAgente;
  contexto: ContextoFase;
  /** Requisitos de la evaluación vigente que Hugo corrigió desde cualquier hilo y nadie deshizo. */
  corregidos?: string[];
  /** Capítulos de la formulación vigente que Hugo cambió desde cualquier hilo y nadie deshizo. */
  cambiados?: string[];
}): Promise<string> {
  const { proyecto } = contexto;
  const indice = await obtenerIndice();
  const estructuracion = seccionesEstructuracion(contexto, corregidos);
  const formulacion = seccionFormulacion(contexto, cambiados);
  const modelo = await seccionModelo(contexto);
  return [
    textoFicha(proyecto),
    lineaEtapa(fase, contexto),
    textoInventario(contexto.documentos),
    ...(fase === "estructuracion" ? [...estructuracion, formulacion] : [formulacion, ...estructuracion]),
    modelo,
    indiceParaPrompt(indice, { uso: "chat", modalidad: proyecto.modalidad, catalogo: catalogoDe(proyecto), linea: proyecto.lineaInversion }),
  ].join("\n\n");
}

/**
 * Todas las herramientas de Hugo sobre el proyecto: las de Estructuración, las
 * de Formulación y las del modelo MGA, en cualquier hilo. `autor` es quien
 * escribió el mensaje que Hugo contesta.
 */
export function herramientasProyecto(
  contexto: ContextoFase,
  registro: ReturnType<typeof registroAccion>,
  ediciones: RegistroEdiciones,
  autor: string | null,
) {
  const lecturas: Lectura[] = [];
  return {
    ...herramientasFormulacion(contexto, registro, ediciones),
    ...herramientasEstructuracion(contexto, registro, ediciones, lecturas, autor),
    ...herramientasModelo({ contexto, ediciones, lecturas, autor }),
  };
}
