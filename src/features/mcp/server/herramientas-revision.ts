import "server-only";
import { z } from "zod";
import { correccionSchema, corregirRequisito, guiaDeEvaluacion, type Correccion } from "./corregir-requisito";
import { edicionCapituloSchema, editarCapitulo, type EdicionCapitulo } from "./editar-capitulo";
import { entregarRevision, guiaDePieza, revisionSchema, type Revision } from "./entregar-revision";
import { deProyecto, porTramos, type HerramientaMcp } from "./herramienta-mcp";

/**
 * Una segunda lectura de lo que hizo Hugo, y las correcciones que la persona
 * pida. Es un extra: nada en la app espera por esto. Ninguna aprueba, y lo que
 * cambian se deshace en el chat como lo de Hugo.
 */
export function herramientasRevisionMcp(): HerramientaMcp[] {
  return [
    porTramos(deProyecto(
      {
        nombre: "leerGuiaRevision",
        titulo: "Leer la guía para revisar",
        descripcion:
          "Lo que se lee antes de corregir o revisar algo que hizo Hugo, con la `version` para entregar. Con pieza evaluacion, los requisitos dudosos de la evaluación en revisión y la lista de los otros, o uno solo con `codigo`, sin el veredicto de Hugo. " +
          "Con pieza documento o idea, el texto y la lista de control para entregarRevision. Úsala solo si la persona pide una revisión o una corrección.",
        esquema: z.object({
          pieza: z.enum(["evaluacion", "documento", "idea"]),
          codigo: z.string().trim().min(1).max(40).optional().describe("Con pieza evaluacion: un solo requisito, aunque no sea dudoso."),
        }),
      },
      async (proyectoId, { pieza, codigo }) => (pieza === "evaluacion" ? guiaDeEvaluacion(proyectoId, codigo as string | undefined) : guiaDePieza(proyectoId, pieza as "documento" | "idea")),
    )),
    deProyecto(
      {
        nombre: "corregirRequisito",
        titulo: "Corregir un requisito de la evaluación",
        descripcion:
          "Compara tu lectura de un requisito con la evaluación en revisión y, si la persona lo pide, la corrige. Respondes cada comprobación con una cita literal y el código calcula el veredicto. " +
          "La primera entrega no guarda: muestra en qué difieren y da un `comprobante` para guardar. Sirve para cualquier requisito que nombre la persona y, por tu cuenta, para los de la guía y los otros que desmienta un documento. Antes lee leerGuiaRevision y el expediente. Lo que cuente el equipo no es soporte.",
        esquema: correccionSchema,
        escribe: true,
        idempotente: true,
      },
      (proyectoId, entrada, usuarioId) => corregirRequisito(proyectoId, entrada as Correccion, usuarioId),
    ),
    deProyecto(
      {
        nombre: "editarCapitulo",
        titulo: "Cambiar un capítulo del documento técnico",
        descripcion:
          "Cambia en su sitio un capítulo del documento técnico en revisión: una frase, un párrafo o una fila de una tabla. Úsala solo si la persona pide el cambio. Antes lee el capítulo en leerDocumentoTecnico con `paraEditar`. " +
          "Cada cifra nueva lleva su cita. Si una operación falla no cambia nada. Hugo lo vuelve a validar y arma el PDF.",
        esquema: edicionCapituloSchema,
        escribe: true,
        idempotente: true,
      },
      (proyectoId, entrada, usuarioId) => editarCapitulo(proyectoId, entrada as EdicionCapitulo, usuarioId),
    ),
    deProyecto(
      {
        nombre: "entregarRevision",
        titulo: "Entregar una revisión",
        descripcion:
          "Deja en el chat del proyecto tu segunda lectura del documento técnico o de la idea que hizo Hugo: los seis puntos de la lista de control y los hallazgos, cada uno con la frase exacta. " +
          "No cambia la pieza ni su dictamen. Antes lee leerGuiaRevision. Úsala solo si la persona la pidió.",
        esquema: revisionSchema,
        escribe: true,
        idempotente: true,
      },
      (proyectoId, entrada, usuarioId) => entregarRevision(proyectoId, entrada as Revision, usuarioId),
    ),
  ];
}
