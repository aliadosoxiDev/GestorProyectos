import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output } from "ai";
import { z } from "zod";
import { FASES, FASES_PROYECTO } from "@/features/catalogos/fases";
import { MODALIDADES, MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES, OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { modelo, muestreoDeterminista, opcionesAnthropic } from "@/lib/ai/models";
import { CATEGORIAS, CATEGORIAS_DE_PROYECTO, ORDEN_CATEGORIAS, esCategoriaDeProyecto, type CategoriaBiblioteca } from "../domain/categorias";
import { bpinSchema, proyectoBibliotecaSchema, tituloDeArchivo, type UbicacionBiblioteca } from "../schemas";

/** Límite de caracteres enviados al clasificador: portada, índice e inicio más el cierre. */
const MAX_INICIO = 28_000;
const MAX_FINAL = 8_000;

export const clasificacionBibliotecaSchema = z.object({
  titulo: z.string().describe("Título claro en español sin extensión de archivo (entre 3 y 140 caracteres)."),
  descripcion: z
    .string()
    .describe(
      "Una o dos frases concretas (15 a 450 caracteres) sobre qué trata y qué temas cubre, para saber cuándo consultarlo.",
    ),
  categoria: z.enum(ORDEN_CATEGORIAS).describe("Categoría de la biblioteca donde debe ubicarse el documento."),
  version: z
    .string()
    .nullable()
    .describe("Versión, mes o año visible en el documento (ej. 'dic. 2026', 'v3', '2025'), o null si no se menciona."),
  bpin: z
    .string()
    .nullable()
    .describe("Código BPIN del proyecto (13 o 14 dígitos, empieza por el año) si el documento lo muestra, o null."),
  proyecto: z
    .string()
    .nullable()
    .describe(
      `Nombre corto del proyecto del que sale el documento (objeto y municipio, hasta 80 caracteres), solo en las categorías ${CATEGORIAS_DE_PROYECTO.join(", ")}. Null en las demás.`,
    ),
  modalidades: z
    .array(z.enum(MODALIDADES))
    .describe("Solo si aplica únicamente a una modalidad específica; [] si aplica a todas o es general."),
  opciones: z
    .array(z.enum(OPCIONES))
    .describe("Solo si aplica únicamente a Fiducia o únicamente a Convenio; [] si aplica a ambas o es general."),
  fases: z
    .array(z.enum(FASES))
    .describe("Solo si aplica únicamente a prefactibilidad o únicamente a factibilidad; [] si aplica a ambas o es general."),
});

export type SalidaClasificacionBiblioteca = z.infer<typeof clasificacionBibliotecaSchema>;

const INSTRUCCIONES = `Eres Hugo, el asistente de Aliados Oxi (firma que estructura proyectos de Obras por Impuestos en Colombia bajo la MGA).

Tu tarea es leer un archivo recién subido a la biblioteca de referencia y ubicarlo directamente donde debe ir, eligiendo su título, para qué sirve, categoría, versión y en qué proyectos aplica.

Categorías disponibles:
${ORDEN_CATEGORIAS.map((c) => `- ${c} (${CATEGORIAS[c].nombre}, ${CATEGORIAS[c].origen}): ${CATEGORIAS[c].descripcion}`).join("\n")}

Guía rápida de categorías:
- conceptos: conceptos de asesores (tributarista, jurídico, técnico), memorandos o notas del equipo de Aliados Oxi.
- normativa: leyes, decretos, resoluciones, manuales operativos, guías o requisitos oficiales de la ART o ministerios.
- listas: listas de verificación o de chequeo de requisitos habilitantes.
- plantillas: formatos en blanco que se diligencian para el expediente (cartas, presupuestos, cronogramas, matrices).
- certificados: modelos en blanco de certificados para firma de la entidad territorial. Un certificado ya diligenciado o firmado para un proyecto concreto no es un modelo: va con el proyecto (propios si es de Aliados Oxi, aprobados si es de otra firma).
- diagnosticos: encuestas o cuadros de diagnóstico, y expedientes de ejemplo sueltos ya diligenciados por Aliados Oxi.
- propios: proyectos que formuló o completó Aliados Oxi (documento técnico, MGA, presupuesto o expediente completo). Si la nota no dice de quién es el proyecto pero se ve que es de la firma, usa propios.
- aprobados: proyectos viabilizados o aprobados que formuló otra firma o entidad (documento técnico, MGA, presupuesto). Si el proyecto es de Aliados Oxi, usa propios.
- precios: listados oficiales de precios unitarios o análisis de precios unitarios (APU) de una gobernación, un municipio o el INVÍAS, y catálogos de precios de acuerdos marco de Colombia Compra Eficiente. Un presupuesto de un proyecto concreto no es un listado de precios: va con el proyecto.
- observaciones: observaciones, conceptos de viabilidad, requerimientos o solicitudes de subsanación que un ministerio, la ART o un evaluador hizo sobre un proyecto.

Modalidades:
${MODALIDADES.map((m) => `- ${m}: ${MODALIDADES_PROYECTO[m].nombre}. ${MODALIDADES_PROYECTO[m].descripcion}`).join("\n")}

Opciones de vinculación:
${OPCIONES.map((o) => `- ${o}: ${OPCIONES_VINCULACION[o].nombre}. ${OPCIONES_VINCULACION[o].descripcion}`).join("\n")}

Fases:
${FASES.map((f) => `- ${f}: ${FASES_PROYECTO[f].nombre}. ${FASES_PROYECTO[f].descripcion}`).join("\n")}

Reglas:
- Escribe en español de Colombia. En título y descripción usa puntos y comas, nunca rayas largas, semirrayas ni punto y coma.
- Título: claro y descriptivo, sin extensión de archivo ni guiones bajos.
- Descripción: 1 o 2 frases que nombren los temas clave del documento para que en el índice se sepa cuándo consultarlo.
- Alcance (modalidades, opciones, fases): sé conservador. Déjalo vacío ([]) si el documento es general o aplica a todas. Restríngelo solo cuando el texto o la nota del usuario indiquen claramente que aplica únicamente a esa modalidad, opción o fase.
- Proyecto: en ${CATEGORIAS_DE_PROYECTO.join(", ")} nombra el proyecto del que sale el documento, por ejemplo "Sede SENA Alto Oriente de Caldas en Pensilvania". Si el documento es de un proyecto que ya está en la lista de proyectos existentes, copia ese nombre exacto para que quede en la misma carpeta. En las demás categorías, null.
- Si el usuario dejó una nota de contexto, úsala para precisar el título, la categoría, la versión o el alcance.`;

/** Recorta un texto extenso conservando el inicio (portada/índice/cuerpo) y el final (firmas/fechas). */
export function fragmentoParaClasificar(texto: string): string {
  const limpio = texto.trim();
  if (limpio.length <= MAX_INICIO + MAX_FINAL) return limpio;
  return `${limpio.slice(0, MAX_INICIO)}\n\n[... contenido intermedio omitido ...]\n\n${limpio.slice(-MAX_FINAL)}`;
}

function normalizarAlcance<T extends string>(valores: readonly T[], posibles: readonly T[]): T[] | null {
  const unicos = [...new Set(valores)];
  if (unicos.length === 0 || unicos.length >= posibles.length) return null;
  return unicos;
}

function limpiarTextoVisible(texto: string): string {
  return texto
    .replace(/\s*[—–;·]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ajusta la salida del modelo a las restricciones de la tabla y las reglas de UI. */
export function normalizarClasificacion(salida: SalidaClasificacionBiblioteca, archivo: string): UbicacionBiblioteca {
  const tituloLimpio = limpiarTextoVisible(salida.titulo).slice(0, 200).trim();
  const titulo = tituloLimpio.length >= 3 ? tituloLimpio : tituloDeArchivo(archivo);

  const descLimpia = limpiarTextoVisible(salida.descripcion).slice(0, 600).trim();
  const descripcion =
    descLimpia.length >= 15 ? descLimpia : `Documento de referencia sobre ${titulo}.`;

  const versionLimpia = salida.version ? limpiarTextoVisible(salida.version).slice(0, 60).trim() : "";
  const proyecto = esCategoriaDeProyecto(salida.categoria) && salida.proyecto
    ? proyectoBibliotecaSchema.safeParse(limpiarTextoVisible(salida.proyecto).slice(0, 120)).data ?? null
    : null;

  return {
    titulo,
    descripcion,
    categoria: salida.categoria,
    version: versionLimpia || null,
    bpin: bpinSchema.safeParse(salida.bpin ?? undefined).data ?? null,
    proyecto,
    modalidades: normalizarAlcance(salida.modalidades, MODALIDADES),
    opciones: normalizarAlcance(salida.opciones, OPCIONES),
    fases: normalizarAlcance(salida.fases, FASES),
  };
}

/**
 * Lee el fragmento del archivo y una nota opcional del usuario para decidir
 * categoría, título, descripción, versión, proyecto y alcance en la biblioteca.
 * Recibe los proyectos que ya tienen subcarpeta para que reutilice su nombre.
 */
export async function clasificarDocumentoBiblioteca({
  documentoId,
  archivo,
  texto,
  nota,
  proyectosExistentes = [],
}: {
  documentoId: string;
  archivo: string;
  texto: string;
  nota?: string;
  proyectosExistentes?: { categoria: CategoriaBiblioteca; proyecto: string }[];
}): Promise<UbicacionBiblioteca> {
  const fragmento = fragmentoParaClasificar(texto);
  const prompt = [
    `Nombre del archivo: ${archivo}`,
    nota ? `Nota del usuario: ${nota}` : null,
    proyectosExistentes.length > 0
      ? `Proyectos existentes:\n${proyectosExistentes.map((p) => `- ${p.proyecto} (${p.categoria})`).join("\n")}`
      : null,
    "",
    "Contenido extraído:",
    fragmento,
  ]
    .filter((linea) => linea !== null)
    .join("\n");

  return propagateAttributes(
    { traceName: "clasificar-documento-biblioteca", sessionId: documentoId, tags: ["biblioteca", "lector"] },
    async () => {
      const resultado = await generateText({
        model: await modelo("lector"),
        instructions: INSTRUCCIONES,
        prompt,
        output: Output.object({ schema: clasificacionBibliotecaSchema }),
        maxOutputTokens: 1_200,
        ...muestreoDeterminista(),
        providerOptions: opcionesAnthropic({ effort: "low" }),
        telemetry: { functionId: "clasificar-documento-biblioteca" },
      });
      return normalizarClasificacion(resultado.output, archivo);
    },
  );
}
