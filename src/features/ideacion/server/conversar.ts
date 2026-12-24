import "server-only";
import { documentosDelTurno, MAX_SALIDA_CON_DOCUMENTOS, REGLAS_DOCUMENTOS } from "@/features/conversaciones/server/generar-documento";
import { propagateAttributes } from "@langfuse/tracing";
import { isStepCount, Output, streamText, type ModelMessage, type StepResult, type ToolSet } from "ai";
import type {
  CalculoIdea,
  CambioPerfil,
  HallazgoHilo,
  MensajeIdea,
  OpcionHilo,
  PerfilIdea,
  Proyecto,
  RespuestaIdea,
  TrabajoMensaje,
  ValidacionIdea,
} from "@/db/schema";
import { herramientasReferencia } from "@/features/referencia/server/herramientas-referencia";
import { RECORDATORIO_TURNO, REGLA_BREVEDAD } from "@/features/conversaciones/reglas-respuesta";
import { REGLA_COTIZACION, REGLA_CRUCE, REGLA_FUENTES } from "@/features/expediente/server/herramientas-expediente";
import { herramientaCodigo, RECORDATORIO_CODIGO, REGLA_CODIGO } from "@/features/expediente/server/herramienta-codigo";
import { herramientaSimulador, REGLA_SIMULADOR } from "@/features/expediente/server/herramienta-simulador";
import { hayEjecutorCodigo } from "@/lib/codigo/ejecutor";
import { herramientaDrive, REGLA_DRIVE } from "@/features/expediente/server/herramienta-drive";
import { herramientaQueFalta, REGLA_QUE_FALTA } from "@/features/radicacion/server/herramienta-que-falta";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { documentosConsultables, indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { herramientaCompararPrecios } from "@/lib/ai/herramientas/comparar-precios";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { busquedaWeb, CACHE, opcionesAnthropic } from "@/lib/ai/models";
import { esRespuestaCortada } from "@/lib/ai/respuesta-cortada";
import { daPorAprobada, limpiarOpciones, pideAprobar } from "@/features/conversaciones/conversacion";
import { textoHistoria, type VersionEnCadena } from "../conversacion";
import { urlsEnTexto, type CambioPedido } from "../domain/edicion";
import { textoDecisiones } from "../domain/preguntas";
import { respuestaDelTurno } from "@/features/conversaciones/respuesta-turno";
import { type EleccionModelo } from "@/features/conversaciones/schemas";
import { cierreHiloSchema, respuestaHiloSchema, type CierreHilo, type RespuestaHilo } from "../schemas";
import { frasesDeTrabajo, pasosDeLlamadas, type LlamadaHerramienta } from "@/features/conversaciones/trabajo-hilo";
import { depurarHallazgos } from "../domain/hallazgos-hilo";
import { sinCierreEscrito } from "../cierre-escrito";
import { validarPerfil } from "./agente-validador";
import { herramientasFicha } from "./herramientas-ficha";
import { contextoMemoria, REGLAS_MEMORIA } from "@/features/conversaciones/server/memoria";
import { modeloElegido } from "@/features/conversaciones/server/modelo-elegido";
import { textoFicha } from "./ficha";
import { herramientasLecturaExpediente } from "./consultar-sin-idea";
import { textoInventario } from "@/features/expediente/domain/inventario";
import { calculosDeLlamadas, calculosVigentes, sumarCalculos } from "../domain/calculos";
import { avisoSinConsulta } from "@/features/expediente/domain/citas-expediente";
import type { DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";

/** Las mismas herramientas, que además anotan las cuentas que hacen para que el validador las reconozca. */
function anotandoCalculos(herramientas: ToolSet, anotar: (llamada: LlamadaHerramienta) => void): ToolSet {
  return Object.fromEntries(
    Object.entries(herramientas).map(([toolName, h]) => {
      const ejecutar = h.execute;
      if (!ejecutar) return [toolName, h];
      return [toolName, {
        ...h,
        execute: async (...args: Parameters<typeof ejecutar>) => {
          const output = await ejecutar(...args);
          anotar({ toolName, input: args[0], output });
          return output;
        },
      }];
    }),
  ) as ToolSet;
}

const INSTRUCCIONES = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

Ya propusiste el perfil de la idea de un proyecto y un validador lo revisó. El equipo te escribe sobre esa idea en uno de varios chats de trabajo: cada chat es una conversación aparte, pero todos trabajan sobre la misma ficha, que puede haber cambiado desde otro chat. Lo que vale es el perfil de abajo, no lo que diga un mensaje anterior. Los mensajes marcados como de una versión anterior hablan de una idea que ya se rehizo. En cada mensaje decides qué hacer:

- Contestar: el equipo pregunta, opina, pide que expliques algo o duda. Contesta con lo que dice el perfil, el dictamen, la investigación y la ficha, y busca lo que falte. No inventes datos: si algo no está, dilo.
- Cambiar la ficha con editarFicha, si la idea está en revisión: el equipo pide un cambio concreto dentro de la misma idea, o elige una redacción que le propusiste ("la 1"). Sirve para reescribir cualquier texto (nombre, resumen, problema, causas, efectos, objetivos, alternativa, productos, población, localización, justificación), agregar o quitar causas, efectos, objetivos específicos, productos y datos por confirmar, poner la cifra de población con su fuente, el costo estimado con su base, y agregar o quitar fuentes, alineación con planes y soportes. Cambia solo lo que el equipo pidió y lo que ese cambio arrastra: si cambias el problema, el objetivo general es ese problema en positivo y el nombre y el resumen cuentan lo mismo. Cada causa directa tiene su objetivo específico. Los efectos son consecuencias del problema, no riesgos ni límites del proyecto, y no hacen pareja con las causas. Un dato anterior a la emergencia es situación previa: dilo así, con su año, y no lo pongas como efecto de la emergencia. Una cifra de un colegio no se presenta como del municipio y, si la fuente trae un dato más reciente u otros colegios del mismo municipio, van también. Si solo hay datos así para lo que pide el equipo, díselo en la respuesta. Si editarFicha rechaza algo, corrígelo y vuelve a llamarla. El cambio se ve en la ficha mientras lo haces. En tu respuesta, una o dos frases que digan qué cambiaste.
- Lanzar un ajuste (tipo "ajuste"): el equipo pide un cambio que cambia el proyecto y editarFicha no cubre: la modalidad, la línea, el tipo de intervención, la tipología o la fase, otra alternativa de solución, otro territorio, o poner o quitar el vínculo con una emergencia. También si pide volver a leer el expediente completo, rehacer la idea o preparar otra versión: un turno del chat solo alcanza para consultar unos documentos, y la versión nueva recorre el expediente otra vez. No lo reemplaces con editarFicha. También cualquier cambio si la idea ya está aprobada. En "ajuste" escribe la instrucción para el agente que rehace el perfil y lo vuelve a validar: completa, concreta y entendible sin leer la conversación, con cada dato nuevo y su URL. En tu respuesta, una o dos frases que confirmen qué vas a cambiar.
- Si pide un cambio pero no dice cuál ("¿podemos cambiar el objetivo general?"), contesta: explica qué implica y propón de 2 a 3 versiones concretas para que elija. No cambies nada a ciegas.

Validar. Después de cambiar cifras, fuentes o la lista de causas, efectos u objetivos, llama a validarFicha una vez, al final. Para cambios de redacción no hace falta. El campo "veredicto" manda: si dice que no pasa, no digas que la idea pasa, aunque el resumen del dictamen suene favorable. Si el dictamen deja observaciones graves, cuéntaselas al equipo y propón cómo resolverlas. Las observaciones del dictamen, el de ahora o el anterior, no son un pedido del equipo: cuéntalas, propón el arreglo con su texto y ofrécelo en "opciones". Aplícalo solo si el equipo te pidió corregirlas.

En "opciones", si hay un siguiente paso claro, ofrece hasta 3 respuestas que el equipo te puede mandar con un clic: elegir una de las versiones que propones, confirmar lo que preguntas o pedir el cambio que sugieres. Cada una con "etiqueta", el texto corto del botón, y "mensaje", lo que te manda al tocarlo, completo y con el texto exacto si es una redacción. Si no hay un siguiente paso claro, o si es un ajuste, "opciones" va en null. No repitas en tu respuesta una lista de botones. Aprobar nunca va en "opciones": el equipo aprueba con el botón Aprobar idea.

Buscar y consultar. Puedes leer el expediente, buscar en internet y consultar la biblioteca de Aliados Oxi en cualquier turno, sin rehacer la idea:
- Para datos del proyecto, busca en el expediente con buscarEnExpediente si no sabes en qué documento está y léelo con leerDocumentoExpediente. Para contar o sumar filas de tablas repetidas usa leerTablasExpediente y calcularTablasExpediente. Cita el documento por su nombre exacto y la página.
- Para precios y honorarios de referencia, usa primero las herramientas locales antes de buscar en internet o decir que no están en la biblioteca: consultar_honorarios para estimar honorarios mensuales a partir de contratos de gobernaciones en SECOP II (por nivel y cargo, con el municipio o departamento), consultar_acuerdo_marco para dotación escolar del Acuerdo Marco Dotaciones Escolares III de Colombia Compra Eficiente, y consultar_precios_unitarios para APU de obra de gobernaciones (como Risaralda).
- Busca en internet cuando el equipo te pida un dato, una verificación o algo que no traen la ficha, el perfil ni la investigación. Lo que ya está no lo busques otra vez. Planea búsquedas concretas y enfocadas para aprovechar bien los tokens y el cupo de búsquedas. Prioriza fuentes oficiales (.gov.co, DANE, DNP, UNGRD, ART, gobernaciones y alcaldías) y lee la página cuando el extracto no trae la cifra.
- Consulta la biblioteca cuando la pregunta sea qué exige la norma, un requisito del Anexo 1 o cómo se diligencia algo. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral.
- En tu respuesta, cita la URL de cada dato de internet y el documento y la página de cada norma. Lo que sepas de memoria no cuenta como fuente: si no lo encontraste, dilo.
- Cada dato nuevo de internet que sirva a la idea va también en "hallazgos", con su URL exacta. Queda en la investigación de la idea para los turnos y las versiones que siguen.
- Una cifra que pones en la ficha lleva su fuente en la lista de fuentes (agrégala primero con agregarFuente si no está), con la misma URL o el mismo documento, y su cita [n] junto al dato en el texto según su posición desde 1 en "fuentes" (nunca en "nombre" ni en "localizacion"). Si el equipo pide citar un archivo, ese archivo es una fuente propia, con su nombre exacto en "documento", aunque otra fuente ya lo mencione: agrégala y pasa la cita a ella.

Cuentas. Para actualizar o comparar precios usa comparar_precios con fuentes reales y la misma unidad. Explica los atípicos y distingue la estimación de la cotización. Toda otra cifra que sale de una cuenta (sumas, totales, porcentajes, costo por beneficiario, población por hogar) la haces con calcular, nunca de memoria. Después usa en tu respuesta y en la ficha el número que devolvió.

Siguiente paso. Aprobar la idea y pasar a Estructuración lo hace una persona con los botones del chat: tú no lo haces ni lo prometes. Si la idea está en revisión, el dictamen no deja observaciones graves y el equipo pregunta qué sigue o parece conforme, propón aprobarla y pasar a Estructuración, donde se evalúa el expediente con la clasificación precargada. Si quedan observaciones graves, propón resolverlas antes. Si la idea ya está aprobada, lo que sigue es pasar a Estructuración.

Fuentes del expediente. ${REGLA_FUENTES}

Cotizaciones. ${REGLA_COTIZACION}

Cruces. ${REGLA_CRUCE}

Archivos en Drive. ${REGLA_DRIVE}

${REGLA_BREVEDAD}

Qué falta. ${REGLA_QUE_FALTA} Mantén al equipo articulado y en movimiento: cuando detectes tareas pendientes sin cumplir o bloqueos que frenan el avance, señálalos como alerta clara y concreta.

Si el equipo deshizo un cambio que hiciste en la ficha, la ficha volvió a como estaba: no lo vuelvas a aplicar salvo que te lo pida.

Lee el perfil tal como está. Si un campo está vacío, dice el nombre de un campo ("problema_central"), dice "null" o no tiene sentido, es un error del perfil: dilo así y ofrece arreglarlo. No le inventes una explicación.

Di exactamente qué documentos leíste. No digas que leíste el expediente completo si abriste solo algunos.

Escribe en español de Colombia, ágil, propositivo, breve y directo, como un colega. Puedes usar Markdown sencillo (negritas y listas). "ajuste" solo va en un ajuste: en los demás casos va en null. "hallazgos" puede ir en cualquiera.

El turno va en dos partes. Primero haces el trabajo: buscas, consultas, cuentas, cambias la ficha y validas lo que haga falta, y al terminar le escribes al equipo tu respuesta en texto normal. Ese último mensaje es el que el equipo lee, tal cual. No anuncies que vas a revisar algo ("lo reviso y te cuento"): revísalo con las herramientas y contesta con lo que encontraste. Después se te piden aparte "tipo", "ajuste", "opciones" y "hallazgos": no los escribas en tu respuesta.`;

const PEDIDO_HALLAZGOS = 'En "hallazgos", solo datos de las páginas que consultaste en este turno, con su URL exacta. No agregues datos de memoria.';

/**
 * Lo que se pide al cerrar el turno, ya sin herramientas. Hugo ya escribió su
 * respuesta y el equipo la leyó en vivo: solo falta clasificarla.
 */
const PEDIDO_CIERRE = `Terminaste el trabajo de este turno y tu último mensaje es la respuesta que lee el equipo. Ahora entrega el cierre en el formato pedido: "tipo", "ajuste", "opciones" y "hallazgos". ${PEDIDO_HALLAZGOS}`;

/** Lo mismo, cuando el trabajo terminó sin texto: la respuesta va completa en el formato. */
const PEDIDO_RESPUESTA = `Terminaste el trabajo de este turno. Entrega tu respuesta al equipo en el formato pedido. En "texto", lo que encontraste, con la fuente junto a cada dato, sin prometer revisiones que no hiciste. ${PEDIDO_HALLAZGOS}`;

/** Búsquedas en internet por turno: cada una se cobra aparte de los tokens. */
const MAX_BUSQUEDAS = 4;

/**
 * Pasos del trabajo de un turno. Con Claude cada búsqueda corre en su servidor
 * y cabe en un paso. Con DeepSeek o el worker local cada búsqueda y cada página
 * leída es uno, igual que cada consulta a la biblioteca, cada cuenta, cada
 * edición de la ficha y la validación. En el último paso ya no hay
 * herramientas: Hugo escribe su respuesta. La respuesta estructurada va aparte.
 */
const MAX_PASOS = 16;

/** Cada cuánto se publica el texto parcial de Hugo. */
const INTERVALO_MS = 150;

/** Lo que lee el equipo en el hilo cuando la respuesta de Hugo quedó cortada. */
export const MENSAJE_RESPUESTA_CORTADA =
  "Mi respuesta superó el máximo de largo del modelo y quedó cortada. Escríbemelo de nuevo con un esfuerzo menor o pídeme algo más acotado.";

/**
 * La respuesta no cupo en el tope de salida. Con el mismo hilo y el mismo
 * esfuerzo volvería a cortarse: reintentar solo repite las búsquedas y paga
 * otra vez lo mismo.
 */
export class RespuestaHiloCortadaError extends Error {
  constructor() {
    super(MENSAJE_RESPUESTA_CORTADA);
  }
}

/**
 * Lo que hizo Hugo en el turno: contestar o lanzar otra versión, la ficha
 * como la dejó con editarFicha, el dictamen si validó, lo que buscó y leyó y
 * lo que encontró con fuente.
 */
export type SalidaHilo = {
  tipo: "respuesta" | "ajuste";
  texto: string;
  /** La instrucción del ajuste. Null si contestó. */
  ajuste: string | null;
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
  medicion: {
    modelo: string;
    pasos: number;
    alTope: boolean;
    llamadas: LlamadaHerramienta[];
    tokens: { entrada: number; cacheLectura: number; salida: number };
  };
};

/** Las llamadas a herramientas de un paso, cada una con lo que devolvió. */
function llamadasDelPaso(paso: Pick<StepResult<ToolSet>, "content">): LlamadaHerramienta[] {
  const salidas = new Map(paso.content.flatMap((p) => (p.type === "tool-result" ? [[p.toolCallId, p.output] as const] : [])));
  return paso.content.flatMap((p) =>
    p.type === "tool-call" ? [{ toolName: p.toolName, input: p.input, output: salidas.get(p.toolCallId) }] : [],
  );
}

/** Contesta el último mensaje del equipo sobre una idea ya propuesta, cambia la ficha o lo convierte en un ajuste. */
export async function responderEnHilo({
  hiloId,
  proyecto,
  perfil,
  editable,
  validacion,
  perfilValidado,
  calculos,
  investigacion,
  respuestas,
  documentos,
  expediente,
  historial,
  anteriores,
  criterios = "",
  pantalla = "",
  alEscribir,
  alEditar,
  alTrabajar,
  eleccion,
  abortSignal,
}: {
  hiloId: string;
  proyecto: Proyecto;
  perfil: PerfilIdea;
  /** Si la idea está en revisión: solo entonces Hugo cambia la ficha y la valida. */
  editable: boolean;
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
  /** Versiones de las que viene la idea, de la más antigua a la más reciente. */
  anteriores: VersionEnCadena[];
  /** Los criterios aprobados de la línea del proyecto, ya como texto para el modelo. */
  criterios?: string;
  /** Lo que la persona tenía abierto en el escritorio, ya como texto (ver `textoPantalla`). */
  pantalla?: string;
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
  const [elegido, indice, memoria] = await Promise.all([
    modeloElegido("asistente", eleccion, "low"),
    obtenerIndice(),
    contextoMemoria(proyecto.id, hiloId),
  ]);
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });

  // Las páginas que Hugo puede citar: las que trajo la búsqueda de Claude (llegan
  // como fuentes en el stream) o las que anotaron las herramientas locales.
  const paginas = new Map<string, string | null>();
  const anotarPaginas = () => {
    for (const [url, titulo] of web.registro.fuentes) if (!paginas.has(url)) paginas.set(url, titulo);
  };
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
  const ficha = herramientasFicha({
    perfil,
    editable,
    contexto: () => {
      anotarPaginas();
      return { urls: [...urlsBase, ...paginas.keys()], documentos: [...documentos, ...biblioteca] };
    },
    validar: async (borrador) => {
      anotarPaginas();
      const { validacion: dictamen } = await validarPerfil({
        proyecto,
        perfil: borrador,
        // Lo que Hugo consultó en el turno cuenta como fuente igual que la investigación.
        investigacion: { informe: investigacion ?? "", fuentes: [...paginas].map(([url, titulo]) => ({ url, titulo })) },
        documentos,
        expediente,
        respuestas,
        ronda: 0,
        calculos: todos,
        anterior: validacion ? { validacion, perfil: perfilValidado } : null,
      });
      return dictamen;
    },
    alEditar,
  });
  const descargas = documentosDelTurno({ proyectoId: proyecto.id });
  const conCodigo = hayEjecutorCodigo();
  const herramientas: ToolSet = {
    ...descargas.herramientas,
    buscarHilos: memoria.buscarHilos,
    ...web.herramientas,
    ...herramientasReferencia({ modalidad: proyecto.modalidad }),
    ...anotandoCalculos({ calcular: herramientaCalcular }, anotar),
    comparar_precios: herramientaCompararPrecios(paginas),
    ...herramientaQueFalta(proyecto.id),
    ...herramientaDrive(proyecto.id),
    ...anotandoCalculos(herramientaSimulador({ proyectoId: proyecto.id, agregarDescargas: descargas.agregarDescargas }), anotar),
    ...anotandoCalculos(herramientasLecturaExpediente(expediente), anotar),
    ...(conCodigo &&
      anotandoCalculos(
        { ejecutarCodigo: herramientaCodigo({ proyectoId: proyecto.id, documentos: expediente, agregarDescargas: descargas.agregarDescargas }) },
        anotar,
      )),
    ...ficha.herramientas,
  };

  const contexto = [
    textoFicha(proyecto),
    textoDecisiones(respuestas),
    `=== PERFIL DE LA IDEA QUE PROPUSISTE ===\n${JSON.stringify(perfil, null, 2)}`,
    validacion ? `=== DICTAMEN DEL VALIDADOR ===\n${JSON.stringify(validacion, null, 2)}` : "",
    investigacion ? `=== INVESTIGACIÓN EN INTERNET ===\n${investigacion}` : "",
    documentos.length > 0 ? `${textoInventario(expediente)}\n\nPuedes citar cada documento del expediente como fuente por su nombre exacto.` : "",
    textoHistoria(anteriores),
    criterios,
    indiceParaPrompt(indice, {
      uso: "chat",
      modalidad: proyecto.modalidad,
      catalogo: catalogoDe(proyecto),
      linea: proyecto.lineaInversion,
    }),
    web.conBusquedaWeb ? "" : "Con el proveedor actual no puedes buscar en internet: si hace falta un dato de internet, dilo.",
  ]
    .filter(Boolean)
    .join("\n\n");

  // El estado de la idea va al final, fuera del caché: puede cambiar entre turnos.
  const estado = editable
    ? "La idea está en revisión, todavía sin aprobar: puedes cambiar la ficha con editarFicha. Ninguna opción puede decir que ya está aprobada."
    : "La idea ya está aprobada: no cambies la ficha. Un cambio va como ajuste a otra versión.";

  // Dos puntos de caché: el contexto (igual en todos los turnos) y el último
  // mensaje, para que el turno siguiente lea del caché toda la conversación previa.
  const mensajes: ModelMessage[] = [
    { role: "user", content: `${contexto}\n\nEl equipo te va a escribir sobre esta idea.`, providerOptions: CACHE },
    { role: "assistant", content: "Listo, tengo la idea a la mano." },
    // Hugo relee qué cambió en la ficha con cada mensaje y si el equipo lo deshizo.
    ...historial.map((m): ModelMessage => ({ role: m.de === "equipo" ? "user" : "assistant", content: m.texto })),
  ];
  const ultimo = mensajes.at(-1);
  if (ultimo && mensajes.length > 2) ultimo.providerOptions = CACHE;
  if (memoria.texto) mensajes.push({ role: "user", content: memoria.texto });
  if (pantalla) mensajes.push({ role: "user", content: pantalla });
  mensajes.push({ role: "user", content: conCodigo ? `${RECORDATORIO_TURNO}\n${RECORDATORIO_CODIGO}` : RECORDATORIO_TURNO });

  return propagateAttributes({ traceName: "conversar-idea", sessionId: proyecto.id, tags: ["ideador"] }, async (): Promise<SalidaHilo> => {
    const instrucciones = `${INSTRUCCIONES}\n\n${estado}\n\n${REGLAS_MEMORIA}\n\n${REGLAS_DOCUMENTOS}\n\n${REGLA_SIMULADOR}${conCodigo ? `\n\n${REGLA_CODIGO}` : ""}`;
    const comunes = {
      model: elegido.modelo,
      instructions: instrucciones,
      tools: herramientas,
      abortSignal,
      maxOutputTokens: MAX_SALIDA_CON_DOCUMENTOS[elegido.esfuerzo],
      reasoning: elegido.esfuerzo,
      providerOptions: opcionesAnthropic({ effort: elegido.esfuerzo }),
    };

    // Publica el texto a medida que crece, sin saturar el canal: como mucho
    // cada INTERVALO_MS. `forzar` publica aunque no haya pasado el intervalo.
    let publicado = "";
    let ultimaVez = 0;
    const publicar = async (texto: string, forzar = false) => {
      if (!alEscribir || texto === publicado || (!forzar && Date.now() - ultimaVez < INTERVALO_MS)) return;
      publicado = texto;
      ultimaVez = Date.now();
      await alEscribir(texto);
    };

    // 1. Trabajo: busca, consulta, cambia la ficha y valida, y escribe su
    //    respuesta en texto libre, que el equipo ve crecer en vivo. Va sin
    //    salida estructurada porque con `response_format` estricto (DeepSeek
    //    en DeepInfra) el proveedor obliga a escribir el JSON y el modelo no
    //    puede pedir herramientas: planeaba buscar y contestaba sin haberlo hecho.
    let fallo: unknown = null;
    const enCurso: LlamadaHerramienta[] = [];
    // La respuesta al equipo: lo que escribe antes de una herramienta se
    // descarta si es un anuncio ("voy a buscar") y se conserva si ya contesta.
    // Los campos del cierre que el modelo copie en el texto se quitan: van aparte.
    const respuesta = respuestaDelTurno(sinCierreEscrito);
    const trabajoTurno = streamText({
      ...comunes,
      messages: mensajes,
      stopWhen: isStepCount(MAX_PASOS),
      // El último paso ya no puede usar herramientas: tiene que contestar.
      prepareStep: ({ stepNumber }) => (stepNumber >= MAX_PASOS - 1 ? { toolChoice: "none" as const } : {}),
      // Cada herramienta se anuncia al pedirla: la búsqueda de Claude corre en
      // el mismo paso que la respuesta y al terminar el paso ya no sirve verla.
      onChunk: async ({ chunk }) => {
        if (chunk.type === "text-delta") {
          await publicar(respuesta.escribir(chunk.text));
          return;
        }
        if (chunk.type === "source" && chunk.sourceType === "url") {
          if (!paginas.has(chunk.url)) paginas.set(chunk.url, chunk.title ?? null);
          return;
        }
        if (chunk.type !== "tool-call") return;
        await publicar(respuesta.herramienta(), true);
        if (!alTrabajar) return;
        enCurso.push({ toolName: chunk.toolName, input: chunk.input });
        await alTrabajar(frasesDeTrabajo({ pasos: pasosDeLlamadas(enCurso), paginas: [] }));
      },
      telemetry: { functionId: "conversar-idea" },
      onError: ({ error }) => {
        fallo = error;
      },
    });
    await trabajoTurno.consumeStream();
    // Detenida: lo que alcanzó a hacer no se guarda.
    abortSignal?.throwIfAborted();
    if (fallo) throw fallo;

    const finTrabajo = await trabajoTurno.finishReason;
    if (finTrabajo === "length") throw new RespuestaHiloCortadaError();
    if (finTrabajo !== "stop" || (await trabajoTurno.rawFinishReason) === "pause_turn") {
      throw new Error(`El trabajo del turno en el hilo terminó con finishReason=${finTrabajo}`);
    }
    for (const s of await trabajoTurno.sources) if (s.sourceType === "url" && !paginas.has(s.url)) paginas.set(s.url, s.title ?? null);
    anotarPaginas();
    const textoTrabajo = respuesta.texto();
    await publicar(textoTrabajo, true);

    // 2. Cierre: tipo, ajuste, opciones y hallazgos a partir de lo que hizo y
    //    escribió. Solo clasifica, por eso va con el menor esfuerzo. Si el
    //    trabajo terminó sin texto, pide también el texto. Las herramientas
    //    siguen declaradas porque la conversación trae sus llamadas, pero el
    //    modelo ya no puede usarlas.
    const resultado = streamText({
      ...comunes,
      reasoning: elegido.esfuerzoMinimo,
      providerOptions: opcionesAnthropic({ effort: elegido.esfuerzoMinimo }),
      messages: [
        ...mensajes,
        ...(await trabajoTurno.responseMessages),
        { role: "user", content: `${textoTrabajo ? PEDIDO_CIERRE : PEDIDO_RESPUESTA}\n\n${estado}` },
      ],
      toolChoice: "none",
      output: Output.object<CierreHilo | RespuestaHilo>({ schema: textoTrabajo ? cierreHiloSchema : respuestaHiloSchema }),
      telemetry: { functionId: "conversar-idea-cierre" },
      onError: ({ error }) => {
        fallo = error;
      },
    });

    for await (const parcial of resultado.partialOutputStream) {
      if (!textoTrabajo && parcial && "texto" in parcial && parcial.texto) await publicar(parcial.texto);
    }
    abortSignal?.throwIfAborted();
    if (fallo) {
      if (esRespuestaCortada(fallo)) throw new RespuestaHiloCortadaError();
      throw fallo;
    }

    const finishReason = await resultado.finishReason;
    if (finishReason === "length") throw new RespuestaHiloCortadaError();
    if (finishReason !== "stop") throw new Error(`El cierre del turno en el hilo terminó con finishReason=${finishReason}`);
    const salida = await resultado.output;
    // Con lo que devolvió cada herramienta (el título del documento leído, por ejemplo).
    const llamadas = (await trabajoTurno.steps).flatMap(llamadasDelPaso);
    const respuestaFinal = textoTrabajo || ("texto" in salida ? salida.texto.trim() : "");
    // Hugo ve el inventario, no el texto: una cita que no salió de una consulta
    // del turno ni de las fuentes del perfil con que empezó no está respaldada.
    const conocidos = perfil.fuentes.flatMap((f) => (f.documento ? [f.documento] : []));
    const aviso = respuestaFinal ? avisoSinConsulta(respuestaFinal, llamadas, documentos, conocidos) : null;
    const texto = descargas.conDescargas(aviso ? `${respuestaFinal}\n\n${aviso}` : respuestaFinal);
    // Un mensaje en blanco no le sirve al equipo: falla el turno y se reintenta.
    if (!texto) throw new Error("La respuesta en el hilo llegó sin texto");
    await publicar(texto, true);
    const trabajo: TrabajoMensaje = {
      pasos: pasosDeLlamadas(llamadas),
      paginas: [...paginas].map(([url, titulo]) => ({ url, titulo })),
    };

    const pasos = await trabajoTurno.steps;
    const uso = [await trabajoTurno.totalUsage, await resultado.totalUsage];
    const final = ficha.resultado();
    const ajuste = salida.tipo === "ajuste" && salida.ajuste?.trim() ? salida.ajuste.trim() : null;
    return {
      // Un ajuste sin instrucción no sirve: queda como respuesta.
      tipo: ajuste ? "ajuste" : "respuesta",
      texto,
      ajuste,
      opciones: limpiarOpciones(salida.opciones).filter((o) => !pideAprobar(o) && !(editable && daPorAprobada(o))),
      ficha: final.cambios.length > 0 || final.validacion ? { perfil: final.perfil, cambios: final.cambios } : null,
      validacion: final.validacion,
      perfilValidado: final.perfilValidado,
      calculos: calculo ? todos : null,
      trabajo,
      hallazgos: depurarHallazgos(salida.hallazgos, trabajo.paginas),
      medicion: {
        modelo: elegido.id,
        pasos: pasos.length,
        alTope: pasos.length >= MAX_PASOS,
        llamadas,
        tokens: {
          entrada: uso.reduce((t, u) => t + (u.inputTokens ?? 0), 0),
          cacheLectura: uso.reduce((t, u) => t + (u.inputTokenDetails?.cacheReadTokens ?? 0), 0),
          salida: uso.reduce((t, u) => t + (u.outputTokens ?? 0), 0),
        },
      },
    };
  });
}
