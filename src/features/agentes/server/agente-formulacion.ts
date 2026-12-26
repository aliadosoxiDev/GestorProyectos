import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { CapituloDocumento } from "@/db/schema";
import { CAPITULOS, capituloPorId } from "@/features/formulacion/domain/capitulos";
import { bloqueEnTexto } from "@/features/formulacion/domain/documento-texto";
import { dictamenVigente, formulacionEnProceso, formulacionVencida } from "@/features/formulacion/domain/estados";
import { motivoParaNoRedactar } from "@/features/formulacion/server/lanzar-formulacion";
import { leerTramo } from "@/features/referencia/server/consulta-referencia";
import { motivoParaNoAprobarDocumento } from "@/features/formulacion/server/revisar-formulacion";
import { motivoParaNoDeclararListoAhora } from "@/features/radicacion/server/declarar-listo";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { aplicarOperacionesCapitulo, type RegistroEdiciones } from "../domain/edicion";
import { enEtapa, motivoProyectoCerrado } from "../domain/fases";
import type { registroAccion } from "./conversar-fase";

/** Lo que Hugo hace con el documento técnico, en cualquier hilo del proyecto. */
export const TAREAS_FORMULACION = `Con el documento técnico (Formulación):
- Contestar: qué dice un capítulo, por qué el validador dejó una observación, de dónde sale una cifra, qué datos faltan y quién los tiene. Contesta con el documento, el dictamen y el expediente. Lee el capítulo con leerCapitulo antes de opinar sobre él: en el contexto solo está el índice.
- Cambiar un capítulo en su sitio con editarCapitulo: para cambios puntuales que el equipo pide o confirma en un documento que espera revisión (una frase, una cifra con su fuente, un párrafo nuevo, una fila de una tabla). Lee antes el capítulo con leerCapitulo y copia el texto a buscar tal cual. El cambio se guarda al terminar tu respuesta, el documento se vuelve a validar y se arma el PDF y el equipo lo puede deshacer. Di qué cambiaste. Espera el nuevo dictamen antes de dar el cambio por validado.
- Redactar con redactarDocumento: cuando el equipo pide una versión nueva o confirma cambios de fondo (varios capítulos, un enfoque distinto, los árboles, datos que se repiten en todo el documento). En "indicaciones" escribe la instrucción para el formulador: completa, concreta y entendible sin leer la conversación, con cada dato nuevo y su fuente (documento y página, o URL), y qué capítulos tocar. Si el documento espera revisión, la versión actual queda con ajustes pedidos y la nueva parte de ella. La redacción corre aparte, pasa por el validador, compila el PDF y tarda varios minutos.
- La redacción no la lanzas tú: queda como tarjeta bajo tu respuesta y corre cuando una persona la confirma. Propónla cuando el equipo la pide o cuando es el siguiente paso claro.
- Proponer aprobar el documento con proponerAprobarDocumento: cuando el equipo te lo pide ("apruébalo") o cuando el validador lo dio por bueno, el PDF está al día y el equipo está conforme. Queda como tarjeta y lo aprueba la persona que la confirma, sobre la edición del PDF que tiene a la vista.
- Proponer declarar el proyecto listo para radicar con proponerDeclararListo: cuando el equipo te lo pide o el documento quedó aprobado. La herramienta revisa los controles de radicación: si alguno no pasa, explica cuál y ofrece resolverlo.

El documento es una vista de los datos del proyecto. El árbol de problemas, el objetivo general y los objetivos específicos, y las tablas de alineación, población, involucrados, presupuesto, cadena de valor, productos con sus indicadores y cronograma los pone el código desde el modelo MGA y el presupuesto: en leerCapitulo salen como "[Aquí va la tabla de ...]". Las cifras clave van como marcadores ({{poblacion_objetivo}}, {{valor_total}}, {{duracion_meses}}...) que el código cambia por el valor vigente. Para cambiar algo de eso no edites el capítulo: cambia el modelo (cambiarModeloMga, fijarDatoModelo) o la cifra del presupuesto (corregirCifras), y el documento se vuelve a validar y a armar solo. Conserva los marcadores al editar la prosa. No inventes cifras: cada dato nuevo con su fuente.`;

/**
 * Largo máximo de las indicaciones para redactar. Holgado frente a los 2.500
 * que se le piden a Hugo: pasarse rechaza la llamada, y cada reintento gasta un
 * paso que relee todo el contexto.
 */
const MAX_INDICACIONES = 8000;

/** Un capítulo en texto, como lo lee Hugo. */
function textoCapitulo(capitulo: CapituloDocumento | undefined): string | null {
  if (!capitulo) return null;
  return [
    ...capitulo.bloques.map(bloqueEnTexto),
    ...capitulo.apartados.flatMap((a) => [`${"#".repeat(a.nivel)} ${a.titulo}`, ...a.bloques.map(bloqueEnTexto)]),
  ].join("\n\n");
}

const fecha = (d: Date) => d.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

/** La formulación vigente como la lee Hugo: estado, dictamen, índice de capítulos y vacíos. */
function textoFormulacion(formulacion: ContextoFase["formulacion"], cambiados: string[]): string {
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
  if (validacion && !dictamenVigente(formulacion)) lineas.push("La edición actual aún no tiene dictamen. No uses conclusiones anteriores.");
  else if (validacion) {
    const observaciones = validacion.observaciones.map(
      (o) => `- [${o.severidad}] ${capituloPorId(o.capitulo)?.titulo ?? o.capitulo}: ${o.detalle} Sugerencia: ${o.sugerencia}`,
    );
    lineas.push(
      `Dictamen del validador: ${validacion.pasa ? "pasa" : "no pasa"} (tras ${formulacion.rondas} ${formulacion.rondas === 1 ? "versión" : "versiones"}). ${validacion.resumen}`,
      ...(observaciones.length > 0 ? ["Observaciones:", ...observaciones] : []),
    );
    if (cambiados.length > 0) {
      lineas.push(
        `Capítulos cambiados desde el chat: ${cambiados.map((id) => capituloPorId(id)?.titulo ?? id).join(", ")}.`,
      );
    }
  }
  if (documento) {
    lineas.push(
      `Nombre corto: ${documento.nombreCorto}. Duración: ${documento.duracionMeses ? `${documento.duracionMeses} meses` : "sin definir"}.`,
      "Capítulos (id, título y largo; léelos con leerCapitulo):",
      ...CAPITULOS.map((c) => {
        const texto = textoCapitulo(documento.capitulos.find((d) => d.id === c.id));
        return `- ${c.id}: ${c.titulo}${texto ? ` (${texto.length.toLocaleString("es-CO")} caracteres)` : " (sin redactar)"}`;
      }),
      documento.vacios.length > 0 ? `Datos por confirmar que declaró el formulador:\n${documento.vacios.map((v) => `- ${v}`).join("\n")}` : "",
    );
  }
  return lineas.filter(Boolean).join("\n");
}

/** Lo de Formulación como lo lee Hugo: el documento técnico con su dictamen y el índice de capítulos. */
export function seccionFormulacion(contexto: ContextoFase, cambiados: string[] = []): string {
  return textoFormulacion(contexto.formulacion, cambiados);
}

/** Las herramientas de Formulación: leer los capítulos, cambiar un capítulo y dejar lista una redacción. */
export function herramientasFormulacion(contexto: ContextoFase, registro: ReturnType<typeof registroAccion>, ediciones: RegistroEdiciones) {
  const formulacion = contexto.formulacion;
  const documento = formulacion?.documento ?? null;
  /** El capítulo como está ahora: con lo que Hugo ya cambió en este turno. */
  const capituloActual = (id: string) =>
    (formulacion && ediciones.capitulo(formulacion.id, id)) ?? documento?.capitulos.find((c) => c.id === id);

  return {
    leerCapitulo: tool({
      description:
        "Lee un capítulo del documento técnico vigente por su id del índice, en tramos de unos 30.000 caracteres, con lo que ya cambiaste en este turno. " +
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
        let texto = textoCapitulo(capituloActual(id));
        if (!texto) return { titulo: plantilla.titulo, error: "El capítulo no se redactó." };
        if (id === "problema" && documento.arbolProblemas) texto += `\n\nÁrbol de problemas: ${JSON.stringify(documento.arbolProblemas)}`;
        if (id === "objetivos" && documento.arbolObjetivos) texto += `\n\nÁrbol de objetivos: ${JSON.stringify(documento.arbolObjetivos)}`;
        const { texto: tramo, rango, siguiente, aviso } = leerTramo(texto, { desde });
        return { titulo: plantilla.titulo, texto: tramo, rango, ...(siguiente !== undefined ? { siguiente } : {}), ...(aviso ? { aviso } : {}) };
      },
    }),

    editarCapitulo: tool({
      description:
        "Cambia un capítulo del documento técnico en revisión, en su sitio y sin otra versión. Busca los textos tal cual están (léelos antes con leerCapitulo) y aplica las operaciones en orden: " +
        "reemplazar un fragmento (con reemplazo vacío lo borra), agregar un párrafo después de un texto, o agregar o quitar una fila de una tabla por su título. " +
        "Si una operación falla no cambia nada y te dice por qué. Úsala solo si el equipo pide o confirma el cambio.",
      inputSchema: z.object({
        capitulo: z.string().describe("Id del capítulo, tal como sale en el índice."),
        operaciones: z
          .array(
            z.discriminatedUnion("operacion", [
              z.object({
                operacion: z.literal("reemplazar"),
                buscar: z.string().describe("Texto exacto del capítulo, dentro de un mismo párrafo, ítem o celda, que aparezca una sola vez."),
                reemplazo: z.string().describe("El texto nuevo, en texto plano. Vacío para borrar el fragmento."),
              }),
              z.object({
                operacion: z.literal("agregarParrafo"),
                despuesDe: z.string().describe("Texto exacto del párrafo, ítem, tabla o título de apartado después del cual va el nuevo."),
                texto: z.string().describe("El párrafo nuevo, en texto plano."),
              }),
              z.object({
                operacion: z.literal("agregarFila"),
                tabla: z.string().describe("Título de la tabla, tal cual."),
                celdas: z.array(z.string()).describe("Una celda por columna. Cifras con separador de miles colombiano."),
              }),
              z.object({
                operacion: z.literal("quitarFila"),
                tabla: z.string().describe("Título de la tabla, tal cual."),
                fila: z.number().int().describe("Qué fila quitar, contando desde 1 sin el encabezado."),
              }),
            ]),
          )
          .min(1)
          .max(10),
      }),
      execute: async ({ capitulo, operaciones }) => {
        const cerrado = motivoProyectoCerrado(contexto.proyecto.estado);
        if (cerrado) return { error: cerrado };
        if (!formulacion || !documento || formulacion.estado !== "esperando_revision") {
          return { error: "Solo se cambia en su sitio un documento que espera revisión. Para otro caso, propón una versión nueva con redactarDocumento." };
        }
        const id = capitulo.trim();
        const plantilla = capituloPorId(id);
        const actual = capituloActual(id);
        if (!plantilla || !actual) return { error: `No hay un capítulo redactado con id "${id}". Usa un id del índice.` };
        const resultado = aplicarOperacionesCapitulo(actual, operaciones);
        if ("error" in resultado) return { error: resultado.error };
        const anotado = ediciones.anotar({
          tipo: "capitulo",
          formulacionId: formulacion.id,
          capitulo: id,
          antes: actual,
          despues: resultado.capitulo,
          fragmentos: resultado.fragmentos,
        });
        if ("error" in anotado) return anotado;
        return {
          ok: true,
          cambio: `el capítulo ${plantilla.titulo}`,
          aviso: "Se guarda al terminar tu respuesta. Se vuelve a validar el documento y se arma el PDF. El equipo lo puede deshacer. Cuéntale qué cambiaste.",
        };
      },
    }),

    redactarDocumento: tool({
      description:
        "Propone una redacción nueva del documento técnico: queda como tarjeta bajo tu respuesta y corre cuando una persona la confirma. Pasa por el validador, compila el PDF y tarda varios minutos. " +
        "Si ya hay un documento, la nueva versión parte de él y cambia lo que digan las indicaciones.",
      inputSchema: z.object({
        indicaciones: z
          .string()
          .max(MAX_INDICACIONES)
          .describe("Instrucción para el formulador, entendible sin leer la conversación: qué capítulos cambiar, cómo, y cada dato nuevo con su fuente. Breve, de unos 2.500 caracteres: el formulador ya lee el expediente, el modelo y el presupuesto, no los repitas."),
      }),
      execute: async ({ indicaciones }) => {
        const motivo = await motivoParaNoRedactar(contexto.proyecto.id);
        if (motivo) return { error: motivo };
        return registro.anotar({ tipo: "redactar", indicaciones: indicaciones.trim() || null });
      },
    }),

    proponerAprobarDocumento: tool({
      description:
        "Propone aprobar el documento técnico que espera revisión, en la edición del PDF que el equipo tiene a la vista: queda como tarjeta bajo tu respuesta y una persona la confirma con un clic. " +
        "Aprobarlo no mueve el proyecto: declararlo listo es otro paso. Si algo lo impide (dictamen desfavorable, PDF atrasado), devuelve el motivo en vez de la tarjeta.",
      inputSchema: z.object({
        nota: z.string().max(2000).optional().describe("La nota de la revisión, si el equipo dijo algo que deba quedar con la aprobación."),
      }),
      execute: async ({ nota }) => {
        if (!enEtapa("formulacion", contexto.proyecto.estado)) return { error: "El proyecto no está en Formulación: el documento no se aprueba ahora." };
        if (!formulacion) return { error: "Todavía no hay documento técnico: primero hay que redactarlo." };
        if (ediciones.todas().some((e) => e.tipo === "capitulo")) {
          return { error: "En este turno cambiaste capítulos: el documento se vuelve a validar y a armar. Propón aprobarlo cuando llegue el dictamen nuevo." };
        }
        const motivo = motivoParaNoAprobarDocumento(formulacion);
        if (motivo) return { error: motivo };
        return registro.anotar({
          tipo: "aprobar_documento",
          indicaciones: nota?.trim() || null,
          sobre: { id: formulacion.id, edicion: formulacion.pdfDeEdicion },
        });
      },
    }),

    proponerDeclararListo: tool({
      description:
        "Propone declarar el proyecto listo para radicar: queda como tarjeta bajo tu respuesta y una persona la confirma con un clic. " +
        "Revisa antes los controles de radicación (documento aprobado con dictamen favorable, requisitos obligatorios y presupuesto). Si alguno no pasa, devuelve el motivo en vez de la tarjeta.",
      inputSchema: z.object({}),
      execute: async () => {
        const motivo = await motivoParaNoDeclararListoAhora(contexto.proyecto.id);
        if (motivo) return { error: `${motivo} Usa queFalta para ver quién resuelve cada uno.` };
        return registro.anotar({ tipo: "declarar_listo", indicaciones: null });
      },
    }),
  };
}
