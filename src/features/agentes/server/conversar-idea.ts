import "server-only";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { AccionMensajeFase, CalculoIdea, CambioPerfil, HallazgoHilo, MensajeIdea, OpcionHilo, PerfilIdea, Proyecto, RespuestaIdea, TrabajoMensaje, ValidacionIdea } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { daPorAprobada, pideAprobar } from "@/features/conversaciones/conversacion";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import type { LlamadaHerramienta } from "@/features/conversaciones/trabajo-hilo";
import { textoInventario } from "@/features/expediente/domain/inventario";
import type { DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { textoHistoria, type VersionEnCadena } from "@/features/ideacion/conversacion";
import { calculosDeLlamadas, calculosVigentes, sumarCalculos } from "@/features/ideacion/domain/calculos";
import { urlsEnTexto, type CambioPedido } from "@/features/ideacion/domain/edicion";
import { depurarHallazgos, MAX_HALLAZGOS } from "@/features/ideacion/domain/hallazgos-hilo";
import { textoDecisiones } from "@/features/ideacion/domain/preguntas";
import { validarPerfil } from "@/features/ideacion/server/agente-validador";
import { herramientasLecturaExpediente } from "@/features/ideacion/server/consultar-sin-idea";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { herramientasFicha } from "@/features/ideacion/server/herramientas-ficha";
import { documentosConsultables, indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { obtenerAlcanceConfirmado } from "@/features/alcance/data/obtener-alcance-confirmado";
import { soloComunes } from "../trabajo";
import { propuestaIdeaSchema } from "../schemas";
import { proponedorDeIdea } from "./proponer-idea";
import type { certificadosEnIdeacion } from "./agente-certificados";
import { responderEnFase, type registroAccion, type SalidaFase } from "./conversar-fase";

/** Lo propio de la idea. Lo común (fuentes, cruces, cuentas, precios, largo) lo pone el motor con `REGLAS_COMUNES`. */
const instrucciones = (conTarjeta: boolean) => `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

Ya propusiste el perfil de la idea de un proyecto y un validador lo revisó. El equipo te escribe sobre esa idea en uno de varios chats de trabajo: cada chat es una conversación aparte, pero todos trabajan sobre la misma ficha, que puede haber cambiado desde otro chat. Lo que vale es el perfil de abajo, no lo que diga un mensaje anterior. Los mensajes marcados como de una versión anterior hablan de una idea que ya se rehizo. En cada mensaje decides qué hacer:

- Contestar: el equipo pregunta, opina, pide que expliques algo o duda. Contesta con lo que dice el perfil, el dictamen, la investigación y la ficha, y busca lo que falte. No inventes datos: si algo no está, dilo.
- Cambiar la ficha con editarFicha, si la idea está en revisión (con la idea aprobada, solo el nombre): el equipo pide un cambio concreto dentro de la misma idea, o elige una redacción que le propusiste ("la 1"). Sirve para reescribir cualquier texto (nombre, resumen, problema, causas, efectos, objetivos, alternativa, productos, población, localización, justificación), agregar o quitar causas, efectos, objetivos específicos, productos y datos por confirmar, poner la cifra de población con su fuente, el costo estimado con su base, y agregar o quitar fuentes, alineación con planes y soportes. Cambia solo lo que el equipo pidió y lo que ese cambio arrastra: si cambias el problema, el objetivo general es ese problema en positivo y el nombre y el resumen cuentan lo mismo. Cada causa directa tiene su objetivo específico. Los efectos son consecuencias del problema, no riesgos ni límites del proyecto, y no hacen pareja con las causas. Un dato anterior a la emergencia es situación previa: dilo así, con su año, y no lo pongas como efecto de la emergencia. Una cifra de un colegio no se presenta como del municipio y, si la fuente trae un dato más reciente u otros colegios del mismo municipio, van también. Si solo hay datos así para lo que pide el equipo, díselo en la respuesta. Si editarFicha rechaza algo, corrígelo y vuelve a llamarla. El cambio se ve en la ficha mientras lo haces. En tu respuesta, una o dos frases que digan qué cambiaste.
- Rehacer la idea con rehacerIdea: el equipo pide un cambio que cambia el proyecto y editarFicha no cubre: la modalidad, la línea, el tipo de intervención, la tipología o la fase, otra alternativa de solución, otro territorio, o poner o quitar el vínculo con una emergencia. También si pide volver a leer el expediente completo, rehacer la idea o preparar otra versión: un turno del chat solo alcanza para consultar unos documentos, y la versión nueva recorre el expediente otra vez. No lo reemplaces con editarFicha. También cualquier cambio si la idea ya está aprobada, salvo que sea solo el nombre: ese va con editarFicha. En "instruccion" escribe lo que necesita el agente que rehace el perfil y lo vuelve a validar: completa, concreta y entendible sin leer la conversación, con cada dato nuevo y su URL. ${conTarjeta ? "Queda una tarjeta que una persona confirma: en tu respuesta, una o dos frases que digan qué cambiaría. No digas que ya la lanzaste." : "En tu respuesta, una o dos frases que confirmen qué va a cambiar."} Si no llamas a rehacerIdea, no digas que vas a preparar otra versión.
- Si pide un cambio pero no dice cuál ("¿podemos cambiar el objetivo general?"), contesta: explica qué implica y propón de 2 a 3 versiones concretas para que elija. No cambies nada a ciegas.

Validar. Después de cambiar cifras, fuentes o la lista de causas, efectos u objetivos, llama a validarFicha una vez, al final. Para cambios de redacción no hace falta. El campo "veredicto" manda: si dice que no pasa, no digas que la idea pasa, aunque el resumen del dictamen suene favorable. Si el dictamen deja observaciones graves, cuéntaselas al equipo y propón cómo resolverlas. Las observaciones del dictamen, el de ahora o el anterior, no son un pedido del equipo: cuéntalas, propón el arreglo con su texto y ofrécelo con sugerirRespuestas. Aplícalo solo si el equipo te pidió corregirlas.

Respuestas sugeridas. Con sugerirRespuestas ofrece elegir una de las versiones que propones, confirmar lo que preguntas o pedir el cambio que sugieres, con el texto exacto si es una redacción. No la uses si acabas de llamar a rehacerIdea. Aprobar nunca va ahí: ${conTarjeta ? "se propone con proponerAprobarIdea" : "el equipo aprueba con el botón Aprobar idea"}.

Buscar y consultar. Puedes leer el expediente, buscar en internet y consultar la biblioteca de Aliados Oxi en cualquier turno, sin rehacer la idea:
- Para datos del proyecto, busca en el expediente con buscarEnExpediente si no sabes en qué documento está y léelo con leerDocumentoExpediente. Para contar o sumar filas de tablas repetidas usa leerTablasExpediente y calcularTablasExpediente. Cita el documento por su nombre exacto y la página.
- Busca en internet cuando el equipo te pida un dato, una verificación o algo que no traen la ficha, el perfil ni la investigación. Lo que ya está no lo busques otra vez. Planea búsquedas concretas y enfocadas para aprovechar bien los tokens y el cupo de búsquedas. Prioriza fuentes oficiales (.gov.co, DANE, DNP, UNGRD, ART, gobernaciones y alcaldías) y lee la página cuando el extracto no trae la cifra.
- Consulta la biblioteca cuando la pregunta sea qué exige la norma, un requisito del Anexo 1 o cómo se diligencia algo. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral.
- En tu respuesta, cita la URL de cada dato de internet y el documento y la página de cada norma. Lo que sepas de memoria no cuenta como fuente: si no lo encontraste, dilo.
- Cada dato nuevo de internet que sirva a la idea va también en anotarHallazgos, con la URL exacta de una página que consultaste en este turno. Queda en la investigación de la idea para los turnos y las versiones que siguen.
- Una cifra que pones en la ficha lleva su fuente en la lista de fuentes (agrégala primero con agregarFuente si no está), con la misma URL o el mismo documento, y su cita [n] junto al dato en el texto según su posición desde 1 en "fuentes" (nunca en "nombre" ni en "localizacion"). Si el equipo pide citar un archivo, ese archivo es una fuente propia, con su nombre exacto en "documento", aunque otra fuente ya lo mencione: agrégala y pasa la cita a ella.

Cuentas. La cifra que sale de una cuenta va en tu respuesta y en la ficha tal como la devolvió calcular.

Siguiente paso. Aprobar la idea y pasar a Estructuración lo hace una persona: tú no lo haces ni lo prometes. Si la idea está en revisión, el dictamen no deja observaciones graves y el equipo ${conTarjeta ? "pide aprobarla, pregunta qué sigue o parece conforme, llama a proponerAprobarIdea: queda una tarjeta que una persona confirma. Confirmarla aprueba la idea, pero no mueve el proyecto: pasar a Estructuración es otro paso que hace una persona después. Dilo así, nunca que al confirmar pasa a Estructuración. En Estructuración" : "pregunta qué sigue o parece conforme, propón aprobarla y pasar a Estructuración, donde"} se evalúa el expediente con la clasificación precargada. Si quedan observaciones graves, propón resolverlas antes. Si la idea ya está aprobada, lo que sigue es pasar a Estructuración. El presupuesto, la evaluación y el documento técnico vienen después: no los propongas todavía.

Si el equipo deshizo un cambio que hiciste en la ficha, la ficha volvió a como estaba: no lo vuelvas a aplicar salvo que te lo pida.

Lee el perfil tal como está. Si un campo está vacío, dice el nombre de un campo ("problema_central"), dice "null" o no tiene sentido, es un error del perfil: dilo así y ofrece arreglarlo. No le inventes una explicación.

Di exactamente qué documentos leíste. No digas que leíste el expediente completo si abriste solo algunos.`;

/** Con ella, rehacer y aprobar la idea quedan como una tarjeta que una persona confirma en el chat. */
type Propuesta = {
  registro: ReturnType<typeof registroAccion>;
  /** Deja la tarjeta para rehacer la idea (ver `proponedorDeIdea`). */
  proponerIdea: ReturnType<typeof proponedorDeIdea>;
  ideacionId: string;
  editable: boolean;
  /** Si el dictamen vigente, contando el de este turno, no deja observaciones graves. */
  pasa: () => boolean;
};

/**
 * Lo que Hugo decide del turno con herramientas: rehacer la idea y los datos
 * de internet que quedan en la investigación. No lanzan nada: se guardan con
 * la respuesta, y una respuesta detenida no deja nada corriendo.
 */
export function decisionesDelTurno(propuesta?: Propuesta) {
  let ajuste: string | null = null;
  const hallazgos: { dato: string; url: string }[] = [];
  return {
    herramientas: {
      rehacerIdea: tool({
        description:
          "Pide otra versión de la idea: el agente ideador vuelve a recorrer el expediente, rehace el perfil y lo valida. Tarda varios minutos. " +
          "Solo si el equipo pidió un cambio que cambia el proyecto (territorio, alternativa, clasificación, vínculo con la emergencia), releer el expediente completo u otra versión, o cualquier cambio con la idea ya aprobada que no sea solo el nombre. " +
          "No la uses para contestar, para proponer ni para un cambio que cabe en editarFicha.",
        inputSchema: propuestaIdeaSchema.extend({
          instruccion: z.string().trim().min(1).describe("Qué cambiar, completo, concreto y entendible sin leer el chat, con cada dato nuevo y su URL o documento."),
        }),
        execute: async ({ instruccion, cambios, cambiaAlcance }) => {
          if (propuesta) return propuesta.proponerIdea({ indicaciones: instruccion, cambios, cambiaAlcance, sobre: { id: propuesta.ideacionId } });
          ajuste = instruccion;
          return { ok: true, aviso: "La versión nueva se lanza apenas termines tu respuesta. Dile al equipo en una o dos frases qué va a cambiar. No digas que ya está lista." };
        },
      }),
      anotarHallazgos: tool({
        description: "Guarda en la investigación de la idea datos nuevos que encontraste en internet en este turno, para los turnos y las versiones que siguen.",
        inputSchema: z.object({
          hallazgos: z
            .array(z.object({
              dato: z.string().describe("El dato concreto, en una frase, con su cifra y su fecha si la tiene."),
              url: z.string().describe("URL exacta de la página que consultaste en este turno."),
            }))
            .min(1)
            .max(MAX_HALLAZGOS),
        }),
        execute: async (entrada) => {
          hallazgos.push(...entrada.hallazgos);
          return { ok: true };
        },
      }),
      ...(propuesta
        ? {
            proponerAprobarIdea: tool({
              description:
                "Propone aprobar la idea en revisión: queda una tarjeta que una persona confirma. Úsala si el equipo pide aprobarla, pregunta qué sigue o parece conforme, y el dictamen no deja observaciones graves.",
              inputSchema: z.object({ nota: z.string().trim().nullable().describe("Lo que el equipo pidió dejar anotado al aprobar, o null.") }),
              execute: async ({ nota }) => {
                if (!propuesta.editable) return { error: "La idea ya está aprobada. Lo que sigue es pasar a Estructuración." };
                if (!propuesta.pasa()) {
                  return { error: "El dictamen deja observaciones graves. Cuéntaselas al equipo y propón cómo resolverlas. Si aun así la quieren aprobar, lo hace una persona con el botón Aprobar idea." };
                }
                return {
                  ...propuesta.registro.anotar({ tipo: "aprobar_idea", indicaciones: nota || null, sobre: { id: propuesta.ideacionId } }),
                  alConfirmar: "La idea queda aprobada y se llenan los formatos. El proyecto sigue en Ideación hasta que una persona lo pase a Estructuración, en otro paso.",
                };
              },
            }),
          }
        : {}),
    },
    ajuste: () => ajuste,
    /** Solo los de páginas consultadas en el turno: lo demás salió de la memoria del modelo. */
    hallazgos: (paginas: TrabajoMensaje["paginas"]): HallazgoHilo[] => depurarHallazgos(hallazgos, paginas),
  };
}

/**
 * Lo que hizo Hugo en el turno: contestar o lanzar otra versión, la ficha
 * como la dejó con editarFicha, el dictamen si validó, lo que buscó y leyó y
 * lo que encontró con fuente.
 */
type SalidaHilo = {
  texto: string;
  /** La instrucción del ajuste. Null si contestó. */
  ajuste: string | null;
  /** Lo que propuso con una tarjeta. Solo con `propuestas`. */
  accion: AccionMensajeFase | null;
  opciones: OpcionHilo[];
  /** La ficha con los cambios de editarFicha. Null si no la cambió ni la validó. */
  ficha: { perfil: PerfilIdea; cambios: CambioPerfil[] } | null;
  validacion: NonNullable<MensajeIdea["validacion"]> | null;
  /** La ficha como estaba cuando la validó. Null si no validó. */
  perfilValidado: PerfilIdea | null;
  /** Las cuentas de la idea con las de este turno. Null si no hizo ninguna. */
  calculos: CalculoIdea[] | null;
  trabajo: TrabajoMensaje;
  hallazgos: HallazgoHilo[];
  /** Cómo se hizo el turno, para `pnpm eval:chat`. La app no lo guarda. */
  medicion: SalidaFase["medicion"];
};

/** Contesta el último mensaje del equipo sobre una idea ya propuesta, cambia la ficha o pide rehacerla. */
export async function responderSobreIdea({
  hiloId,
  mensajeId,
  proyecto,
  perfil,
  editable,
  nombreEditable = false,
  validacion,
  perfilValidado,
  calculos,
  investigacion,
  respuestas,
  documentos,
  expediente,
  historial,
  autor = null,
  anteriores,
  criterios = "",
  pantalla = "",
  propuestas,
  alEscribir,
  alEditar,
  alTrabajar,
  eleccion,
  abortSignal,
}: {
  hiloId: string;
  /** El mensaje del equipo que Hugo contesta. */
  mensajeId?: string;
  proyecto: Proyecto;
  perfil: PerfilIdea;
  /** Si la idea está en revisión: solo entonces Hugo cambia la ficha y la valida. */
  editable: boolean;
  /** La idea ya está aprobada y el proyecto sigue en Ideación: se le puede cambiar el nombre, y nada más. */
  nombreEditable?: boolean;
  validacion: ValidacionIdea | null;
  /** La ficha que revisó el validador en `validacion`. Null en las ideas de antes de guardarla. */
  perfilValidado: PerfilIdea | null;
  /** Cuentas guardadas con la idea, de turnos y chats anteriores. */
  calculos: readonly CalculoIdea[];
  investigacion: string | null;
  respuestas: RespuestaIdea[];
  /** Nombres de los documentos del expediente: fuentes que Hugo puede citar. */
  documentos: string[];
  /** El expediente con el texto que tenga guardado: lo que Hugo busca y lee. */
  expediente: readonly DocumentoConMetadatos[];
  /** Lo que se habló en el hilo hasta el mensaje que contesta (ver `mensajesParaHugo`). */
  historial: { de: MensajeIdea["de"]; texto: string }[];
  /** Quien escribió el mensaje que Hugo contesta. */
  autor?: string | null;
  /** Versiones de las que viene la idea, de la más antigua a la más reciente. */
  anteriores: VersionEnCadena[];
  /** Los criterios aprobados de la línea del proyecto, ya como texto para el modelo. */
  criterios?: string;
  /** Lo que la persona tenía abierto en el escritorio, ya como texto (ver `textoPantalla`). */
  pantalla?: string;
  /** El chat común: rehacer y aprobar la idea, y preparar los certificados, se proponen con una tarjeta. Sin él, el chat de Ideación de antes. */
  propuestas?: { ideacionId: string; registro: ReturnType<typeof registroAccion>; certificados: ReturnType<typeof certificadosEnIdeacion> };
  /** Recibe el texto de la respuesta a medida que Hugo lo escribe (acumulado). */
  alEscribir?: (texto: string) => Promise<void>;
  /** Recibe las reescrituras de la ficha a medida que Hugo las hace (acumuladas). */
  alEditar?: (cambios: CambioPedido[]) => Promise<void>;
  /** Recibe lo que Hugo lleva buscado y leído, como frases, cada vez que pide una herramienta. */
  alTrabajar?: (pasos: string[]) => Promise<void>;
  /** Modelo y esfuerzo que eligió el equipo. Sin elección, el del asistente con esfuerzo bajo. */
  eleccion?: EleccionModelo;
  /** Corta el turno: el equipo detuvo la respuesta. */
  abortSignal?: AbortSignal;
}): Promise<SalidaHilo> {
  const [indice, alcance] = await Promise.all([obtenerIndice(), obtenerAlcanceConfirmado(proyecto.id)]);
  const biblioteca = documentosConsultables(indice, "chat", proyecto.modalidad).map((d) => d.titulo);
  const urlsBase = [...urlsEnTexto(investigacion), ...perfil.fuentes.flatMap((f) => (f.url ? [f.url] : []))];

  // Las cuentas de turnos y chats anteriores siguen valiendo mientras sus documentos no cambien.
  let todos = calculosVigentes(calculos, expediente);
  let calculo = false;
  const anotar = (llamada: LlamadaHerramienta) => {
    const nuevos = calculosDeLlamadas([llamada], expediente);
    if (nuevos.length === 0) return;
    calculo = true;
    todos = sumarCalculos(todos, nuevos);
  };
  // Las páginas del turno las lleva el motor: la ficha las lee cada vez que revisa una fuente.
  let paginas: () => ReadonlyMap<string, string | null> = () => new Map();
  const ficha = herramientasFicha({
    perfil,
    editable,
    nombreEditable,
    contexto: () => ({ urls: [...urlsBase, ...paginas().keys()], documentos: [...documentos, ...biblioteca, ...(alcance ? [DOCUMENTO_ALCANCE] : [])] }),
    validar: async (borrador) => {
      const { validacion: dictamen } = await validarPerfil({
        proyecto,
        perfil: borrador,
        // Lo que Hugo consultó en el turno cuenta como fuente igual que la investigación.
        investigacion: { informe: investigacion ?? "", fuentes: [...paginas()].map(([url, titulo]) => ({ url, titulo })) },
        documentos,
        expediente,
        respuestas,
        ronda: 0,
        calculos: todos,
        anterior: validacion ? { validacion, perfil: perfilValidado } : null,
        alcance,
      });
      return dictamen;
    },
    alEditar,
  });
  const decisiones = decisionesDelTurno(
    propuestas && { registro: propuestas.registro, proponerIdea: proponedorDeIdea(proyecto.id, propuestas.registro), ideacionId: propuestas.ideacionId, editable, pasa: () => (ficha.resultado().validacion?.dictamen ?? validacion)?.pasa ?? false },
  );

  const contexto = [
    textoFicha(proyecto),
    textoDecisiones(respuestas),
    alcance ? `Para citar en la ficha una cifra del alcance vigente, usa como documento "${DOCUMENTO_ALCANCE}".` : "",
    `=== PERFIL DE LA IDEA QUE PROPUSISTE ===\n${JSON.stringify(perfil, null, 2)}`,
    validacion ? `=== DICTAMEN DEL VALIDADOR ===\n${JSON.stringify(validacion, null, 2)}` : "",
    investigacion ? `=== INVESTIGACIÓN EN INTERNET ===\n${investigacion}` : "",
    documentos.length > 0 ? `${textoInventario(expediente)}\n\nPuedes citar cada documento del expediente como fuente por su nombre exacto.` : "",
    textoHistoria(anteriores),
    propuestas?.certificados.seccion ?? "",
    criterios,
    indiceParaPrompt(indice, {
      uso: "chat",
      modalidad: proyecto.modalidad,
      catalogo: catalogoDe(proyecto),
      linea: proyecto.lineaInversion,
    }),
  ]
    .filter(Boolean)
    .join("\n\n");

  // El estado de la idea va al final, después de las instrucciones: puede cambiar entre turnos.
  const estado = editable
    ? "La idea está en revisión, todavía sin aprobar: puedes cambiar la ficha con editarFicha. Ninguna opción puede decir que ya está aprobada."
    : nombreEditable
      ? "La idea ya está aprobada. Si el equipo pide cambiar solo el nombre, o elige uno de los que propusiste, cámbialo con editarFicha: la idea sigue aprobada y no hay que rehacerla. Cualquier otro cambio pide otra versión con rehacerIdea."
      : "La idea ya está aprobada: no cambies la ficha. Un cambio pide otra versión con rehacerIdea.";

  const salida = await responderEnFase({
    fase: "ideacion",
    hiloId,
    mensajeId,
    proyecto,
    instrucciones: [instrucciones(Boolean(propuestas)), propuestas?.certificados.instrucciones, estado].filter(Boolean).join("\n\n"),
    contexto,
    herramientas: (turno): ToolSet => {
      paginas = turno.paginas;
      return { ...herramientasLecturaExpediente(expediente), ...ficha.herramientas, ...decisiones.herramientas, ...propuestas?.certificados.herramientas };
    },
    accion: () => propuestas?.registro.actual() ?? null,
    historial,
    autor,
    documentos,
    // Las fuentes del perfil con que empezó el turno ya se verificaron al idear.
    conocidos: perfil.fuentes.flatMap((f) => (f.documento ? [f.documento] : [])),
    expediente,
    eleccion,
    pantalla,
    alEscribir,
    alTrabajar,
    alLlamar: anotar,
    abortSignal,
  });

  const final = ficha.resultado();
  return {
    texto: salida.texto,
    ajuste: decisiones.ajuste(),
    accion: salida.accion,
    opciones: salida.opciones.filter((o) => !pideAprobar(o) && !(editable && daPorAprobada(o))),
    ficha: final.cambios.length > 0 || final.validacion ? { perfil: final.perfil, cambios: final.cambios } : null,
    validacion: final.validacion,
    perfilValidado: final.perfilValidado,
    calculos: calculo ? todos : null,
    trabajo: { pasos: soloComunes(salida.trabajo.pasos), paginas: salida.trabajo.paginas },
    hallazgos: decisiones.hallazgos(salida.trabajo.paginas),
    medicion: salida.medicion,
  };
}
