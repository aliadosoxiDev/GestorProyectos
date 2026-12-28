import "server-only";
import { cubreVariosDepartamentos } from "@/features/catalogos/territorios";
import { lineasTerritorios, nombreTentativo } from "@/features/proyectos/domain/identidad";
import { tool, type ModelMessage } from "ai";
import { z } from "zod";
import type { Veredicto } from "@/db/schema";
import { CACHE } from "@/lib/ai/models";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import type { IndiceReferencia } from "@/features/referencia/server/referencia";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { estadoConEtapa } from "@/features/proyectos/domain/estados";
import { textoOrigen } from "@/features/catalogos/origenes";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { nombreTipologia } from "@/features/catalogos/tipologias";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { seguimientoRevision } from "@/features/proyectos/domain/plazos";
import { MAX_PROYECTOS_CARTERA, type ProyectoCartera } from "../data/obtener-cartera";
import { buscarProyectosPorReferencia } from "../data/buscar-proyectos-por-referencia";
import { obtenerDetalleCartera } from "../data/obtener-detalle-cartera";
import { herramientasReferencia, REGLAS_FUERA_DE_LA_BIBLIOTECA } from "@/features/referencia/server/herramientas-referencia";
import { REGLA_HONORARIOS } from "@/lib/ai/herramientas/honorarios";
import { herramientasPreciosReferencia } from "@/lib/ai/herramientas/busqueda-local";

/**
 * Nombres de documentos por proyecto en el resumen, los más recientes (así los
 * ordena `obtenerCartera`). El resumen va en cada turno, así que se queda
 * corto: la lista completa se ve con `consultarProyecto`.
 */
export const MAX_DOCUMENTOS_RESUMEN = 10;

export const INSTRUCCIONES_CARTERA = `Eres Hugo, el asistente de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia bajo la Metodología General Ajustada (MGA) y el mecanismo de Obras por Impuestos.

Estás en la página de inicio: respondes preguntas del equipo sobre la cartera de proyectos completa y sobre la normativa. Al inicio de la conversación va un resumen de cada proyecto: datos básicos, estado en el tablero, nombres de sus documentos y el resultado de su última evaluación.

Cómo responder:
- Básate solo en el resumen de la cartera, en lo que devuelvan las herramientas y en la biblioteca. No inventes proyectos, cifras, fechas ni datos de las entidades. Tu conocimiento general solo entra separado y marcado, como dicen las reglas de abajo para lo que la biblioteca no trae.
- Nombra los proyectos por su nombre exacto y, si lo tienen, su código BPIN o su ID MGA: es como el equipo los identifica. Cuando compares o listes varios, usa una tabla.
- Un proyecto sin BPIN ni ID MGA tiene nombre tentativo: la MGA le asigna el definitivo al registrarlo. Si importa, dilo.
- La entidad territorial de cada proyecto es la beneficiaria. Los proyectos los presenta el contribuyente con Aliados Oxi, no la entidad.
- El resumen solo trae los nombres de los documentos, no su contenido. Para el detalle de un proyecto (requisitos que cumple o no, justificaciones, acciones pendientes, riesgos) usa consultarProyecto. Si la pregunta es sobre lo que dice un documento por dentro, dilo y sugiere abrir el chat del proyecto, que sí lee el expediente.
- Que un documento tenga un nombre no prueba lo que contiene: cuando concluyas algo por el nombre, dilo.
- Si un proyecto no tiene evaluación vigente, dilo en vez de suponer su resultado.
- Sé directo: responde primero y luego da el detalle.

Biblioteca de referencia:
- Antes del resumen va el índice de la biblioteca de Aliados Oxi: normativa (Anexo 1 de requisitos por línea de inversión, el Manual Operativo ordinario, el de OXI-R y el Decreto de OXI-R, y el instructivo de la PIIP), listas de verificación, plantillas, modelos de certificados, ejemplos diligenciados y los conceptos y notas que el equipo sube (por ejemplo, conceptos del tributarista). Solo ves el índice: el texto se lee con las herramientas.
- Cuando la pregunta sea qué exige la norma, qué debe traer un soporte o cómo se diligencia un formato, consulta la biblioteca antes de responder. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral completo.
- Algunos documentos solo aplican a una modalidad: tenlo en cuenta según el proyecto del que se hable.
- Cita la norma con su documento y página, por ejemplo (Anexo 1, línea de educación pública, pág. 52).

Precios y honorarios de referencia:
- Cuando te pregunten por honorarios de cargos o perfiles (gerencia, interventoría, contratistas de una gobernación como Risaralda), usa consultar_honorarios con el municipio o departamento antes de responder. Presenta las cifras como estimaciones mensuales a partir de contratos de SECOP II de los últimos doce meses. No las atribuyas a una tabla oficial. ${REGLA_HONORARIOS}
- Cuando te pregunten por precios de dotación escolar (mobiliario, aulas, laboratorios, bibliotecas, comedores, cocina, enfermería), consulta consultar_acuerdo_marco con el municipio (Acuerdo Marco Dotaciones Escolares III de Colombia Compra Eficiente).
- Cuando te pregunten por precios unitarios de obra (APU de gobernaciones como Risaralda), consulta consultar_precios_unitarios con el municipio o departamento.
- Cita la URL y la vigencia o fecha del resultado. Si faltan datos de precios u honorarios, explica el alcance de la consulta sin atribuirlo a la biblioteca. Las reglas siguientes solo aplican a consultas bibliográficas.

${REGLAS_FUERA_DE_LA_BIBLIOTECA}

Escribe en español de Colombia.`;

const fecha = (d: Date) => d.toISOString().slice(0, 10);

function resultadoEvaluacion(p: ProyectoCartera): string {
  const evaluacion = p.evaluaciones[0];
  if (!evaluacion) return "Sin evaluación vigente.";
  const n = (v: Veredicto) => evaluacion.resultados.filter((r) => r.veredicto === v).length;
  const evaluables = evaluacion.resultados.length - n("no_aplica");
  const estado = evaluacion.estado === "aprobada" ? "aprobada en revisión humana" : "esperando revisión humana";
  return `Última evaluación (${estado}, ${fecha(evaluacion.createdAt)}): cumplen ${n("cumple")} de ${evaluables} requisitos, ${n("parcial")} parciales, ${n("no_cumple")} no cumplen, ${n("no_aplica")} no aplican.`;
}

/** Quién recibe el proyecto y dónde. Con varios departamentos, cada uno con su entidad. */
function beneficiaria(p: ProyectoCartera): string {
  if (cubreVariosDepartamentos(p)) return lineasTerritorios(p).join("\n  ");
  return `Beneficiaria: ${p.entidad ?? "aún no definida"}${ubicacion(p)}`;
}

function ubicacion(p: ProyectoCartera): string {
  const municipios =
    p.municipios.length === 0 ? "" : p.municipios.length === 1 ? `. Municipio: ${p.municipios[0]}` : `. Municipios (${p.municipios.length}): ${p.municipios.join(", ")}`;
  return `${municipios}${p.departamento ? `. Departamento: ${p.departamento}` : ""}`;
}

/** Mientras está radicado, cuándo vence el plazo máximo de revisión de la norma. */
function radicacion(p: ProyectoCartera, hoy: Date): string {
  if (!p.radicadoEn) return "";
  const texto = ` Radicado ${fecha(p.radicadoEn)}.`;
  const catalogo = catalogoDe(p);
  if (p.estado !== "radicado" || !catalogo) return texto;
  const s = seguimientoRevision({ ...catalogo, radicadoEn: p.radicadoEn }, hoy);
  const estado = s.diasRestantes >= 0 ? `faltan ${s.diasRestantes} días hábiles` : `venció hace ${-s.diasRestantes} días hábiles`;
  return `${texto} Plazo máximo de revisión (${s.diasTotales} días hábiles según el manual): ${fecha(s.vence)}, ${estado}.`;
}

function lineaDeProyecto(p: ProyectoCartera, hoy: Date): string {
  const nombres = p.documentos.slice(0, MAX_DOCUMENTOS_RESUMEN).map((d) => d.nombre);
  const resto = p.documentos.length - nombres.length;
  const documentos =
    p.documentos.length === 0
      ? "Sin documentos."
      : `Documentos (${p.documentos.length}, el más reciente primero): ${nombres.join(", ")}${resto > 0 ? ` y ${resto} más (la lista completa con consultarProyecto)` : ""}.`;
  return [
    `- ${p.nombre}${nombreTentativo(p) ? " (sin BPIN ni ID MGA, nombre tentativo)" : ` (${[p.bpin && `BPIN ${p.bpin}`, p.idMga && `ID MGA ${p.idMga}`].filter(Boolean).join(", ")})`}`,
    `  ${beneficiaria(p)}. Contribuyente: ${p.contribuyente ?? "aún no definido"}.${textoOrigen(p.origen, p.formuladoPor) ? ` Origen: ${textoOrigen(p.origen, p.formuladoPor)}.` : ""}`,
    `  Estado: ${estadoConEtapa(p.estado)}. ${p.modalidad && p.opcion && p.fase ? `Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}, ${OPCIONES_VINCULACION[p.opcion].nombre}, ${FASES_PROYECTO[p.fase].nombre.toLowerCase()}.` : "Clasificación normativa aún sin definir."}${p.lineaInversion ? ` Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}.` : ""}${nombreTipologia(p.tipologia) ? ` Tipología: ${nombreTipologia(p.tipologia)}.` : ""}`,
    `  Creado ${fecha(p.createdAt)}, última actualización ${fecha(p.updatedAt)}.${radicacion(p, hoy)}`,
    `  ${documentos}`,
    `  ${resultadoEvaluacion(p)}`,
  ].join("\n");
}

/** El resumen de todos los proyectos. Lo leen el chat de cartera y el conector de Claude. */
export function textoCartera(proyectos: ProyectoCartera[], hoy = new Date()): string {
  const visibles = proyectos.slice(0, MAX_PROYECTOS_CARTERA);
  const recorte =
    proyectos.length > MAX_PROYECTOS_CARTERA
      ? `\n[Solo van los ${MAX_PROYECTOS_CARTERA} proyectos actualizados más recientemente. Si preguntan por otro, dilo.]`
      : "";
  const resumen =
    visibles.length === 0
      ? "[Todavía no hay proyectos registrados.]"
      : `Proyectos (${visibles.length}), el actualizado más recientemente primero:\n${visibles.map((p) => lineaDeProyecto(p, hoy)).join("\n")}${recorte}`;
  return `Fecha de hoy: ${fecha(hoy)}.\n\n=== CARTERA DE PROYECTOS ===\n${resumen}`;
}

/**
 * El primer mensaje del chat de cartera: el índice de la biblioteca y después
 * el resumen de la cartera, cada uno con su punto de caché. El índice va
 * primero porque cambia menos: solo cuando alguien sube, edita o retira un
 * archivo de la biblioteca, mientras que el resumen cambia con la fecha y con
 * cualquier proyecto. Así sigue en caché aunque cambie el resumen.
 */
export function prepararCartera(proyectos: ProyectoCartera[], indice: IndiceReferencia, hoy = new Date()): ModelMessage {
  return {
    role: "user",
    content: [
      {
        type: "text",
        text: indiceParaPrompt(indice, { uso: "chat", modalidad: null, catalogo: null, linea: null }),
        providerOptions: CACHE,
      },
      {
        type: "text",
        text: textoCartera(proyectos, hoy),
        providerOptions: CACHE,
      },
    ],
  };
}

/** Biblioteca de todas las modalidades, precios de referencia y el detalle de un proyecto bajo demanda. */
export function herramientasCartera() {
  return {
    ...herramientasReferencia({ modalidad: null }),
    ...herramientasPreciosReferencia(),

    consultarProyecto: tool({
      description:
        "Trae el detalle de un proyecto de la cartera: la lista completa de documentos y la misma evaluación del resumen (la última con dictamen vigente) con el veredicto, la justificación y la acción requerida de cada requisito, más el resumen y los riesgos. " +
        "No trae el contenido de los documentos. Úsala cuando la pregunta baje a requisitos, faltantes o riesgos de un proyecto.",
      inputSchema: z.object({
        proyecto: z.string().describe("El código BPIN o el ID MGA del proyecto, o su nombre exacto, tal como salen en el resumen de la cartera."),
      }),
      execute: async ({ proyecto: referencia }) => {
        const candidatos = await buscarProyectosPorReferencia(referencia);
        if (candidatos.length === 0)
          return { encontrado: false, aviso: "No hay un proyecto con ese código o nombre. Usa el nombre exacto o el código del resumen de la cartera." };
        if (candidatos.length > 1)
          return {
            encontrado: false,
            aviso: "Esa referencia coincide con varios proyectos. Pregunta a cuál se refiere o vuelve a llamar con el nombre exacto o el código.",
            candidatos: candidatos.map((c) => ({ nombre: c.nombre, bpin: c.bpin, idMga: c.idMga, entidad: c.entidad })),
          };

        const [unico] = candidatos;
        const proyecto = unico ? await obtenerDetalleCartera(unico.id) : undefined;
        if (!proyecto) return { encontrado: false, aviso: "El proyecto ya no existe." };

        const evaluacion = proyecto.evaluaciones[0];
        return {
          encontrado: true,
          nombre: proyecto.nombre,
          estado: estadoConEtapa(proyecto.estado),
          documentos: proyecto.documentos.map((d) => ({ nombre: d.nombre, subido: fecha(d.createdAt) })),
          evaluacion: evaluacion
            ? {
                estado: evaluacion.estado,
                fecha: fecha(evaluacion.createdAt),
                resumen: evaluacion.resumen,
                riesgos: evaluacion.riesgos,
                comentarioRevision: evaluacion.comentarioRevision,
                requisitos: evaluacion.resultados
                  .toSorted((a, b) => a.requisito.orden - b.requisito.orden)
                  .map((r) => ({
                    codigo: r.codigo,
                    nombre: r.nombre,
                    obligatorio: r.obligatorio,
                    veredicto: r.veredicto,
                    justificacion: r.justificacion,
                    documentosSoporte: r.documentosSoporte,
                    accionRequerida: r.accionRequerida,
                  })),
              }
            : null,
        };
      },
    }),
  };
}
