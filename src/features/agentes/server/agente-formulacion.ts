import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { DocumentoTecnico } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { CAPITULOS, capituloPorId } from "@/features/formulacion/capitulos";
import { bloqueEnTexto } from "@/features/formulacion/documento-texto";
import { formulacionEnProceso, formulacionVencida } from "@/features/formulacion/estados";
import { motivoParaNoRedactar } from "@/features/formulacion/server/lanzar-formulacion";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { conEstadoVigente } from "@/features/presupuesto/estado";
import { indiceParaPrompt, leerTramo } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { herramientaLeerDocumento, textoListaExpediente } from "./expediente";
import type { registroAccion } from "./conversar-fase";

export const INSTRUCCIONES_FORMULACION = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA). Trabajas con el equipo en la etapa de Formulación: redactar el documento técnico con la plantilla de la MGA, pasarlo por el validador y dejarlo listo para que una persona lo apruebe.

En cada mensaje decides qué hacer:
- Contestar: qué dice un capítulo, por qué el validador dejó una observación, de dónde sale una cifra, qué datos faltan y quién los tiene. Contesta con el documento, el dictamen y el expediente. Lee el capítulo con leerCapitulo antes de opinar sobre él: en el contexto solo está el índice.
- Proponer cambios: si el equipo quiere cambiar algo del documento, di exactamente qué cambiarías (la redacción nueva, la cifra con su fuente) para que lo confirme.
- Redactar con redactarDocumento: cuando el equipo pide una versión nueva o confirma los cambios. En "indicaciones" escribe la instrucción para el formulador: completa, concreta y entendible sin leer la conversación, con cada dato nuevo y su fuente (documento y página, o URL), y qué capítulos tocar. Si el documento espera revisión, la versión actual queda con ajustes pedidos y la nueva parte de ella. La redacción corre aparte, pasa por el validador, compila el PDF y tarda varios minutos.
- Lanza la redacción solo si el equipo la pide o la confirma. Si crees que conviene, propónla y ofrécela con sugerirRespuestas.

No editas tú el documento: cada cambio va como una versión nueva con redactarDocumento.`;

/** Caracteres de un capítulo, para que Hugo sepa cuánto pesa antes de leerlo. */
function textoCapitulo(documento: DocumentoTecnico, id: string): string | null {
  const capitulo = documento.capitulos.find((c) => c.id === id);
  if (!capitulo) return null;
  return [
    ...capitulo.bloques.map(bloqueEnTexto),
    ...capitulo.apartados.flatMap((a) => [`${"#".repeat(a.nivel)} ${a.titulo}`, ...a.bloques.map(bloqueEnTexto)]),
  ].join("\n\n");
}

const fecha = (d: Date) => d.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

/** La formulación vigente como la lee Hugo: estado, dictamen, índice de capítulos y vacíos. */
function textoFormulacion(formulacion: ContextoFase["formulacion"]): string {
  const cabecera = "=== DOCUMENTO TÉCNICO ===";
  if (!formulacion) return `${cabecera}\nTodavía no se ha redactado.`;
  const lineas = [`${cabecera}\nÚltima versión: ${formulacion.estado}, del ${fecha(formulacion.createdAt)}.`];
  if (formulacionVencida(formulacion)) lineas.push("La redacción dejó de avanzar hace más de una hora: se puede volver a pedir.");
  else if (formulacionEnProceso(formulacion.estado)) lineas.push("Hugo la está redactando ahora: no se puede pedir otra hasta que termine.");
  if (formulacion.estado === "fallida") lineas.push(`La redacción falló: ${formulacion.error ?? "sin detalle"}.`);
  if (formulacion.indicaciones) lineas.push(`Se redactó con estas indicaciones: ${formulacion.indicaciones}`);
  if (formulacion.comentarioRevision) lineas.push(`Comentario de la revisión: ${formulacion.comentarioRevision}`);
  if (formulacion.documentosOmitidos.length > 0) lineas.push(`Documentos que no alcanzó a leer: ${formulacion.documentosOmitidos.join(", ")}`);

  const { documento, validacion } = formulacion;
  if (validacion) {
    const observaciones = validacion.observaciones.map(
      (o) => `- [${o.severidad}] ${capituloPorId(o.capitulo)?.titulo ?? o.capitulo}: ${o.detalle} Sugerencia: ${o.sugerencia}`,
    );
    lineas.push(
      `Dictamen del validador: ${validacion.pasa ? "pasa" : "no pasa"} (tras ${formulacion.rondas} ${formulacion.rondas === 1 ? "versión" : "versiones"}). ${validacion.resumen}`,
      ...(observaciones.length > 0 ? ["Observaciones:", ...observaciones] : []),
    );
  }
  if (documento) {
    lineas.push(
      `Nombre corto: ${documento.nombreCorto}. Duración: ${documento.duracionMeses ? `${documento.duracionMeses} meses` : "sin definir"}.`,
      "Capítulos (id, título y largo; léelos con leerCapitulo):",
      ...CAPITULOS.map((c) => {
        const texto = textoCapitulo(documento, c.id);
        return `- ${c.id}: ${c.titulo}${texto ? ` (${texto.length.toLocaleString("es-CO")} caracteres)` : " (sin redactar)"}`;
      }),
      documento.vacios.length > 0 ? `Datos por confirmar que declaró el formulador:\n${documento.vacios.map((v) => `- ${v}`).join("\n")}` : "",
    );
  }
  return lineas.filter(Boolean).join("\n");
}

function textoEtapasAnteriores({ evaluacion, presupuesto }: ContextoFase): string {
  const fila = conEstadoVigente(presupuesto, new Date());
  return [
    "=== DE ESTRUCTURACIÓN ===",
    evaluacion?.estado === "aprobada"
      ? `Evaluación aprobada del ${fecha(evaluacion.createdAt)}. ${evaluacion.resumen ?? ""}`.trim()
      : "No hay una evaluación aprobada.",
    fila?.presupuesto
      ? "El presupuesto y el cronograma se armaron en Estructuración: el formulador pone sus tablas tal cual en los capítulos de presupuesto y cronograma."
      : "No se armó el presupuesto en Estructuración: el formulador arma esas tablas con el expediente.",
  ].join("\n");
}

/** El contexto de Formulación: ficha, expediente, lo de Estructuración, el documento con su dictamen e índice de la biblioteca. */
export async function contextoFormulacion(contexto: ContextoFase): Promise<string> {
  const { proyecto } = contexto;
  const indice = await obtenerIndice();
  return [
    textoFicha(proyecto),
    `Estado del proyecto: ${proyecto.estado}.`,
    textoListaExpediente(contexto.documentos),
    textoEtapasAnteriores(contexto),
    textoFormulacion(contexto.formulacion),
    indiceParaPrompt(indice, { uso: "chat", modalidad: proyecto.modalidad, catalogo: catalogoDe(proyecto), linea: proyecto.lineaInversion }),
  ].join("\n\n");
}

/** Las herramientas de Formulación: leer el expediente y los capítulos, y dejar lista una redacción. */
export function herramientasFormulacion(contexto: ContextoFase, registro: ReturnType<typeof registroAccion>) {
  const documento = contexto.formulacion?.documento ?? null;
  return {
    leerDocumentoExpediente: herramientaLeerDocumento(contexto.documentos),

    leerCapitulo: tool({
      description:
        "Lee un capítulo del documento técnico vigente por su id del índice, en tramos de unos 30.000 caracteres. " +
        "Los árboles de problemas y objetivos van con el capítulo 'problema' y 'objetivos'. Si la respuesta trae `siguiente`, falta texto.",
      inputSchema: z.object({
        capitulo: z.string().describe("Id del capítulo, tal como sale en el índice."),
        desde: z.number().int().min(0).optional(),
      }),
      execute: async ({ capitulo, desde }) => {
        if (!documento) return { error: "Todavía no hay un documento técnico redactado." };
        const id = capitulo.trim();
        const plantilla = capituloPorId(id);
        if (!plantilla) return { error: `No hay un capítulo con id "${id}". Usa un id del índice.` };
        let texto = textoCapitulo(documento, id);
        if (!texto) return { titulo: plantilla.titulo, error: "El capítulo no se redactó." };
        if (id === "problema" && documento.arbolProblemas) texto += `\n\nÁrbol de problemas: ${JSON.stringify(documento.arbolProblemas)}`;
        if (id === "objetivos" && documento.arbolObjetivos) texto += `\n\nÁrbol de objetivos: ${JSON.stringify(documento.arbolObjetivos)}`;
        const { texto: tramo, rango, siguiente, aviso } = leerTramo(texto, { desde });
        return { titulo: plantilla.titulo, texto: tramo, rango, ...(siguiente !== undefined ? { siguiente } : {}), ...(aviso ? { aviso } : {}) };
      },
    }),

    redactarDocumento: tool({
      description:
        "Deja lista una redacción nueva del documento técnico, que se lanza al terminar tu respuesta: pasa por el validador y compila el PDF, y tarda varios minutos. " +
        "Si ya hay un documento, la nueva versión parte de él y cambia lo que digan las indicaciones. Úsala solo si el equipo la pide o la confirma.",
      inputSchema: z.object({
        indicaciones: z
          .string()
          .max(3000)
          .describe("Instrucción para el formulador, completa y entendible sin leer la conversación: qué capítulos cambiar, cómo, y cada dato nuevo con su fuente."),
      }),
      execute: async ({ indicaciones }) => {
        const motivo = await motivoParaNoRedactar(contexto.proyecto.id);
        if (motivo) return { error: motivo };
        return registro.anotar({ tipo: "redactar", indicaciones: indicaciones.trim() || null });
      },
    }),
  };
}
