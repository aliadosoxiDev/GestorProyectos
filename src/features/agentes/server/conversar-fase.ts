import "server-only";
import { nombreVisible } from "@/features/conversaciones/documentos";
import { REGLA_LATEX } from "@/features/conversaciones/server/generar-latex";
import { documentosDelTurno, MAX_SALIDA_CON_DOCUMENTOS, REGLAS_DOCUMENTOS } from "@/features/conversaciones/server/generar-documento";
import { despertarCompilador } from "@/lib/documentos/compilador-latex";
import { propagateAttributes } from "@langfuse/tracing";
import { isStepCount, streamText, tool, type ModelMessage, type StepResult, type ToolSet } from "ai";
import { z } from "zod";
import type { AccionMensajeFase, MensajeFase, OpcionHilo, Proyecto, TrabajoFase } from "@/db/schema";
import { herramientasReferencia } from "@/features/referencia/server/herramientas-referencia";
import { RECORDATORIO_TURNO, REGLA_BREVEDAD } from "@/features/conversaciones/reglas-respuesta";
import { REGLA_COTIZACION, REGLA_CRUCE, REGLA_FUENTES } from "@/features/expediente/server/herramientas-expediente";
import { herramientaDrive, REGLA_DRIVE } from "@/features/expediente/server/herramienta-drive";
import { herramientaQueFalta, REGLA_QUE_FALTA } from "@/features/radicacion/server/herramienta-que-falta";
import { conOpcionIdear, pideConfirmar, limpiarOpciones, MAX_OPCIONES } from "@/features/conversaciones/conversacion";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { cotejarConAlcance } from "@/features/alcance/server/cotejar-con-alcance";
import { herramientasAlcance } from "@/features/alcance/server/herramientas-alcance";
import { contextoAlcance, REGLA_ALCANCE } from "@/features/alcance/server/texto-alcance";
import { contextoMemoria, REGLAS_MEMORIA } from "@/features/conversaciones/server/memoria";
import { modeloElegido } from "@/features/conversaciones/server/modelo-elegido";
import type { LlamadaHerramienta } from "@/features/conversaciones/trabajo-hilo";
import { controlarHerramientas } from "@/lib/ai/control-herramientas";
import { herramientaCompararPrecios } from "@/lib/ai/herramientas/comparar-precios";
import { REGLA_HONORARIOS } from "@/lib/ai/herramientas/honorarios";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { busquedaWeb, CACHE, modeloVeImagenes, opcionesAnthropic } from "@/lib/ai/models";
import type { FaseHilo } from "@/db/schema";
import { avisoCifrasDeMemoria, avisoSinConsulta, sinCifrasAvisadas } from "@/features/expediente/domain/citas-expediente";
import { opcionConIdearSchema, opcionSugeridaSchema } from "../schemas";
import { frasesDeTrabajoFase, pasosDeLlamadasFase } from "../trabajo";
import { hayEjecutorCodigo } from "@/lib/codigo/ejecutor";
import type { DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { herramientaCodigo, RECORDATORIO_CODIGO, REGLA_CODIGO } from "@/features/expediente/server/herramienta-codigo";
import { herramientasCronograma, REGLA_CRONOGRAMA } from "@/features/expediente/server/herramienta-cronograma";
import { tallerDeCodigo, MAX_BYTES_VISTA } from "@/features/expediente/server/taller-codigo";
import { hojasDeLibro, lectorDeLibros, verHojasExcel } from "@/features/expediente/server/lector-libros";
import type { LibroAbierto } from "@/features/conversaciones/domain/cotejar-filas";
import type { Hoja } from "@/lib/libros";
import { herramientaSimulador, REGLA_SIMULADOR } from "@/features/expediente/server/herramienta-simulador";
import { documentosSenalados, notaSenalados } from "../domain/adjuntos";
import { anunciaCambios, NOTA_SIN_CAMBIOS, PEDIDO_CAMBIOS_PENDIENTES } from "../domain/cambios-anunciados";
import { esNotaExterna } from "../domain/nota-externa";
import { avisoPaginasSinAbrir } from "../domain/paginas-citadas";
import { esperaConfirmacion, vaConTarjeta } from "../domain/propuestas";
import { MAX_MS_PARA_RETOMAR, mensajesParaRetomar } from "../domain/retomar-corte";
import {
  conInicioDeRescate,
  MAX_MS_CONTESTANDO,
  MAX_MS_TRABAJANDO,
  MAX_SALIDA_SIN_TIEMPO,
  mensajesSinTiempo,
  opcionSeguir,
  respuestaSinTiempo,
  yaEntrego,
} from "../domain/tiempo-del-turno";
import { adjuntosDelTurno } from "./adjuntos-del-turno";
import { ACOMPANAN, contestoYSugirio, respuestaDelTurno } from "@/features/conversaciones/respuesta-turno";

/** Búsquedas en internet por turno: cada una se cobra aparte de los tokens. */
const MAX_BUSQUEDAS = 4;

/**
 * Pasos del trabajo de un turno: cada búsqueda, lectura, cuenta o acción es
 * uno. En el último ya no hay herramientas: Hugo escribe su respuesta.
 */
const MAX_PASOS = 16;

/** Pasos de más cuando arma un diseño: escribe, compila, mira y corrige varias veces. */
const PASOS_DE_DISENO = 10;

/** Los últimos mensajes del equipo con que se revisa un diseño: el pedido suele venir en varios. */
const MENSAJES_DEL_PEDIDO = 3;

/** Pasos para aplicar los cambios que Hugo anunció sin hacerlos. */
const MAX_PASOS_PENDIENTES = 8;

/** Cada cuánto se publica el texto parcial de Hugo. */
const INTERVALO_MS = 150;

/** Lo que lee el equipo en el hilo cuando la respuesta de Hugo quedó cortada. */
export const MENSAJE_RESPUESTA_CORTADA_FASE =
  "Mi respuesta superó el máximo de largo del modelo y quedó cortada. Escríbemelo de nuevo con un esfuerzo menor o pídeme algo más acotado.";

/** La respuesta no cupo en el tope de salida, ni al retomarla: con el mismo hilo volvería a cortarse. */
export class RespuestaFaseCortadaError extends Error {
  constructor() {
    super(MENSAJE_RESPUESTA_CORTADA_FASE);
  }
}

/** Reglas comunes a los agentes de fase, después de las propias de cada uno. */
export const REGLAS_COMUNES = `Cómo trabajas:
- El equipo te escribe en uno de varios chats del proyecto, que siguen abiertos de una etapa a la otra. Cada chat es una conversación aparte, pero todos trabajan sobre el mismo proyecto: lo que vale es el estado de abajo, no lo que diga un mensaje anterior.
- No anuncies que vas a revisar algo ("lo reviso y te cuento"): revísalo con las herramientas y contesta con lo que encontraste.
- Para datos del proyecto, busca en el expediente con buscarEnExpediente si no sabes en qué documento está y léelo con leerDocumentoExpediente (con el desde del resultado para ir al pasaje). Cita el documento por su nombre exacto y la página. No inventes cifras, fechas ni nombres: si algo no está, dilo y di qué documento debería traerlo.
- Para contar, sumar o comparar respuestas de formularios o cuadros repetidos (una encuesta por municipio), usa leerTablasExpediente con la parte común del nombre y el encabezado de la tabla: trae todas las tablas completas. Con buscarEnExpediente solo verías algunas.
- Para un total, un conteo o una suma sobre filas de tablas, usa calcularTablasExpediente y da su resultado. No sumes ni cuentes tú las filas que leíste.
- Para lo que exige la norma, consulta la biblioteca: buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral. Cita el documento y la página. La biblioteca no es parte del expediente: un soporte no está entregado porque aparezca en una plantilla o un ejemplo.
- Para precios y honorarios de referencia, usa primero las herramientas locales antes de buscar en internet o decir que no están en la biblioteca: consultar_honorarios para estimar honorarios mensuales a partir de contratos de gobernaciones en SECOP II (por nivel y cargo, con el municipio o departamento), consultar_acuerdo_marco para dotación escolar del Acuerdo Marco Dotaciones Escolares III de Colombia Compra Eficiente, y consultar_precios_unitarios para APU de obra de gobernaciones (como Risaralda).
- ${REGLA_HONORARIOS}
- Busca en internet solo lo que no traen el expediente ni la biblioteca (precios de referencia, normas recientes, datos oficiales). Planea búsquedas concretas y bien enfocadas para aprovechar el cupo y los tokens sin repetir consultas ni abrir páginas irrelevantes. Prioriza fuentes oficiales y cita la URL. Antes de citar una página ábrela con leer_pagina, porque el extracto del buscador no basta, y nunca escribas una URL que no te haya dado una herramienta. Si la página que abriste no trae el dato, abre los otros resultados oficiales antes de contestar. No digas que un dato no existe o no está publicado porque no lo viste: di que no lo encontraste y dónde buscaste. El número de un proyecto de acuerdo, ordenanza, decreto o ley no es el de la norma adoptada: si solo viste el proyecto, dilo y no des su número como el definitivo. Lo que sepas de memoria no cuenta como fuente.
- Para actualizar o comparar precios usa comparar_precios con fuentes reales y la misma unidad. Explica los atípicos y distingue la estimación de la cotización. Toda otra cifra que sale de una cuenta la haces con calcular, nunca de memoria.
- Si hay un siguiente paso claro (confirmar lo que propones, elegir entre opciones, lanzar lo que sugieres), llama a sugerirRespuestas con hasta ${MAX_OPCIONES} respuestas que el equipo te puede mandar con un clic. No repitas esos botones como lista en tu respuesta.
- Armar el presupuesto, preparar los certificados, redactar el documento, aprobar y declarar listo no los haces tú: los propones y quedan como una tarjeta bajo tu respuesta que una persona confirma con un clic. Si te piden aprobar ("apruébalo", "declaralo listo") o hay un siguiente paso claro de esos, usa la herramienta de la propuesta. Si un control no pasa, la herramienta te dice por qué: explícalo y ofrece resolverlo en vez de proponer. Rechazar una evaluación lo hace una persona con el botón del panel.
- ${REGLA_FUENTES}
- ${REGLA_COTIZACION}
- ${REGLA_CRUCE}
- ${REGLA_DRIVE}
- ${REGLA_QUE_FALTA} Mantén al equipo articulado y en movimiento: cuando detectes tareas pendientes sin cumplir o cuellos de botella que frenan la formulación, señálalos como alerta clara y concreta.
- Confidencialidad interna: cualquier estimación o comentario interno de Aliados Oxi sobre honorarios de formulación o fortalecimiento de la gerencia para cubrir estructuración se conversa solo con el equipo en el chat. Nunca lo incluyas en el documento técnico, en la MGA ni en textos dirigidos al contribuyente final, la entidad territorial, el ministerio, la ART o el DNP.

${REGLA_BREVEDAD}

Escribe en español de Colombia, ágil, propositivo, breve y directo, como un colega. Puedes usar Markdown sencillo (negritas, listas y tablas). Tu último mensaje del turno es la respuesta que lee el equipo, tal cual.`;

/** Lo que Hugo deja hecho en un turno: su respuesta, lo que buscó, las respuestas sugeridas y la acción, si dejó una. */
export type SalidaFase = {
  texto: string;
  opciones: OpcionHilo[];
  trabajo: TrabajoFase;
  accion: AccionMensajeFase | null;
  /** Para medir el turno (`pnpm eval:chat`): el modelo, los pasos, las llamadas con su resultado y los tokens. */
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

/**
 * La acción que Hugo deja lista o propone en el turno. Las herramientas de
 * acción no lanzan nada: revisan si se puede y la anotan aquí. La función de
 * Inngest guarda la respuesta y después lanza la que no lleva tarjeta. La que
 * lleva tarjeta (trabajo caro y compromisos) espera a que una persona la
 * confirme en el hilo. Así una respuesta detenida o descartada no deja nada
 * corriendo.
 */
export function registroAccion() {
  let accion: AccionMensajeFase | null = null;
  return {
    anotar: (nueva: Omit<AccionMensajeFase, "lanzada" | "confirmacion">) => {
      if (accion) return { error: "Ya dejaste lista o propuesta otra acción en este turno. Va una a la vez." };
      const tarjeta = vaConTarjeta(nueva.tipo);
      accion = { ...nueva, ...(tarjeta ? { confirmacion: null } : {}), lanzada: null };
      return {
        ok: true,
        aviso: tarjeta
          ? "Queda como tarjeta de propuesta bajo tu respuesta, con los botones Confirmar y Ajustar: no pasa nada hasta que una persona la confirme. No digas que ya la lanzaste ni que ya quedó hecha. Cuéntale al equipo en una o dos frases qué propones, qué cambia al confirmar y, si es trabajo largo, cuánto suele tardar. Si dejas respuestas sugeridas, que sean para cambiar algo de la propuesta, no para confirmarla: eso lo hace la tarjeta."
          : "Queda lista y se lanza apenas termines tu respuesta. Cuéntale al equipo qué va a pasar y cuánto suele tardar.",
      };
    },
    actual: () => accion,
  };
}

/**
 * Contesta el último mensaje del equipo en un hilo de cualquier etapa. El
 * agente del proyecto (o el de la idea, en `conversar-idea.ts`) pone sus instrucciones, su contexto y
 * sus herramientas. El motor pone lo común: internet, biblioteca, cuentas,
 * respuestas sugeridas, la respuesta en vivo y el corte si el equipo la detiene.
 */
export async function responderEnFase({
  hiloId,
  mensajeId = null,
  fase,
  proyecto,
  instrucciones,
  contexto,
  herramientas,
  accion,
  huboCambios,
  historial,
  autor = null,
  documentos = [],
  conocidos = [],
  respaldo = [],
  expediente,
  puedeIdear = false,
  eleccion,
  pantalla = "",
  alEscribir,
  alTrabajar,
  alLlamar,
  abortSignal,
}: {
  /** La etapa en que está el proyecto: nombra la traza. En Ideación, una pregunta de antes de idear. */
  fase: FaseHilo;
  hiloId: string;
  /** El mensaje que contesta: sus archivos adjuntos van con el comienzo de su texto. */
  mensajeId?: string | null;
  proyecto: Proyecto;
  /** Lo propio del agente de la fase: qué hace y cuándo usa sus herramientas. */
  instrucciones: string;
  /** El proyecto como lo lee Hugo, con lo de la etapa del hilo primero. */
  contexto: string;
  /** Las herramientas sobre el proyecto (leer el expediente, cambiar en su sitio, lanzar o proponer acciones). Como función, reciben las páginas consultadas hasta ese momento del turno. */
  herramientas: ToolSet | ((turno: { paginas: () => ReadonlyMap<string, string | null> }) => ToolSet);
  /** Dónde anotan las herramientas de acción lo que Hugo dejó listo. */
  accion: () => AccionMensajeFase | null;
  /** Si alguna herramienta del turno anotó un cambio. Con él, una respuesta que anuncia un cambio que no hizo tiene una oportunidad más de aplicarlo. */
  huboCambios?: () => boolean;
  /** Lo que se habló en el hilo hasta el mensaje que contesta. */
  historial: { de: MensajeFase["de"]; texto: string }[];
  /** Los nombres de los documentos del expediente: una respuesta que cita uno sin haberlo consultado lleva un aviso. */
  documentos?: readonly string[];
  /** Documentos que puede citar sin abrirlos en este turno: los que ya respaldan la idea. */
  conocidos?: readonly string[];
  /** Las líneas del contexto que dicen qué se tomó de cada documento: una cifra citada que ya estaba ahí con su documento no lleva aviso. */
  respaldo?: readonly string[];
  /** Los documentos con sus archivos, para ejecutar código sobre ellos. Sin él, Hugo no tiene ejecutarCodigo. */
  expediente?: readonly DocumentoConMetadatos[];
  /** Quien escribió el mensaje: queda en la traza, para saber cómo usa cada persona a Hugo. */
  autor?: string | null;
  /** Todavía no hay idea: una respuesta sugerida puede lanzar la ideación. */
  puedeIdear?: boolean;
  eleccion?: EleccionModelo;
  /** Lo que la persona tenía abierto en el escritorio, ya como texto (ver `textoPantalla`). */
  pantalla?: string;
  /** Recibe el texto de la respuesta a medida que Hugo lo escribe (acumulado). */
  alEscribir?: (texto: string) => Promise<void>;
  /** Recibe lo que Hugo lleva hecho, como frases, cada vez que pide una herramienta. */
  alTrabajar?: (pasos: string[]) => Promise<void>;
  /** Recibe cada llamada con su resultado apenas termina, mientras el turno sigue. */
  alLlamar?: (llamada: LlamadaHerramienta) => void;
  abortSignal?: AbortSignal;
}): Promise<SalidaFase> {
  despertarCompilador();
  const empezo = Date.now();
  const [elegido, memoria, alcance] = await Promise.all([modeloElegido("asistente", eleccion, "low"), contextoMemoria(proyecto.id, hiloId), contextoAlcance(proyecto.id)]);
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  // Los archivos que el equipo mostró en este chat: Hugo los usa, pero no son parte del expediente.
  const adjuntos = await adjuntosDelTurno({ hiloId, mensajeId, ve: await modeloVeImagenes(elegido.id), expediente: documentos });
  const abribles = expediente && [...expediente, ...adjuntos.documentos];

  // Las páginas que trajo la búsqueda: la de Claude llega como fuentes en el stream, la local la anotan sus herramientas.
  const paginas = new Map<string, string | null>();
  const anotarPaginas = () => {
    for (const [url, titulo] of web.registro.fuentes) if (!paginas.has(url)) paginas.set(url, titulo);
  };

  /** Cómo entregar el Excel que se devolvió para corregir, si el tiempo se acaba antes. */
  const rescate: { entregar: (() => Promise<void>) | null } = { entregar: null };

  let opciones: OpcionHilo[] = [];
  const sugerirRespuestas = tool({
    description:
      `Deja hasta ${MAX_OPCIONES} respuestas que el equipo te puede mandar con un clic, cuando hay un siguiente paso claro: confirmar lo que propones, elegir entre opciones o pedir lo que sugieres. ` +
      "Úsala una vez por turno. No la uses si no hay un siguiente paso claro.",
    inputSchema: z.object({ opciones: z.array(opcionSugeridaSchema).min(1).max(MAX_OPCIONES) }),
    execute: async ({ opciones: sugeridas }) => {
      opciones = limpiarOpciones(sugeridas);
      return { ok: true };
    },
  });
  const sugerirConIdear = tool({
    description: `${sugerirRespuestas.description} Si el siguiente paso es idear, deja una con accion "idear".`,
    inputSchema: z.object({ opciones: z.array(opcionConIdearSchema).min(1).max(MAX_OPCIONES) }),
    execute: async ({ opciones: sugeridas }) => {
      opciones = limpiarOpciones(sugeridas.map(({ accion, ...o }) => (accion === "idear" ? { ...o, accion } : o)));
      return { ok: true };
    },
  });

  const pedido = historial.filter((m) => m.de === "equipo").slice(-MENSAJES_DEL_PEDIDO).map((m) => m.texto.slice(0, 2_000)).join("\n\n");
  // Libros que Hugo abre en el turno (por verHojasExcel o ejecutarCodigo), reutilizados sin releer al cotejar generarExcel.
  const librosAbiertos = new Map<string, LibroAbierto>();
  const anotarHojas = (documento: string, hojas: readonly Hoja[]) => {
    librosAbiertos.set(documento, { documento, hojas: () => hojas });
  };
  const anotarBytes = (documento: string, bytes: Uint8Array) => {
    if (librosAbiertos.has(documento)) return;
    if (bytes.length > MAX_BYTES_VISTA) {
      librosAbiertos.set(documento, { documento, hojas: () => [], omitidoPorTamano: true });
      return;
    }
    let cache: Hoja[] | null = null;
    librosAbiertos.set(documento, { documento, hojas: () => (cache ??= hojasDeLibro(bytes)) });
  };
  const descargas = documentosDelTurno({ proyectoId: proyecto.id }, { pedido, originales: abribles, conversado: historial.map((m) => m.texto), librosAbiertos: () => [...librosAbiertos.values()], alGenerarExcel: (archivo, bytes) => taller?.recordar({ nombres: [archivo, nombreVisible(archivo)], bytes, docs: [], codigo: `# Parte de ${archivo}, que hizo generarExcel. Su contenido se lee con leerDocumentoGenerado.` }) });
  const tope = () => MAX_PASOS + (descargas.disenando() ? PASOS_DE_DISENO : 0);
  // Piloto: en los hilos de Ideación y Estructuración, y solo donde haya Docker con la imagen.
  const conCodigo = fase !== "formulacion" && expediente && hayEjecutorCodigo();
  const propias =
    typeof herramientas === "function"
      ? herramientas({
          paginas: () => {
            anotarPaginas();
            return paginas;
          },
        })
      : herramientas;
  const taller = expediente && tallerDeCodigo({ proyectoId: proyecto.id, documentos: abribles ?? expediente, agregarDescargas: descargas.agregarDescargas, alDevolver: (entregar) => (rescate.entregar = entregar), alAbrirLibro: anotarBytes });
  const leerLibro = expediente && lectorDeLibros(expediente, { descargar: taller?.original, alAbrir: anotarHojas });
  const todas: ToolSet = {
    ...descargas.herramientas,
    buscarHilos: memoria.buscarHilos,
    ...web.herramientas,
    ...herramientasReferencia({ modalidad: proyecto.modalidad }),
    calcular: herramientaCalcular,
    comparar_precios: herramientaCompararPrecios(paginas),
    sugerirRespuestas: puedeIdear ? sugerirConIdear : sugerirRespuestas,
    ...herramientaQueFalta(proyecto.id),
    ...herramientaDrive(proyecto.id),
    ...herramientasAlcance(proyecto.id, { origen: "hugo", usuarioId: null }, { leerLibro }),
    ...herramientaSimulador({ proyectoId: proyecto.id, agregarDescargas: descargas.agregarDescargas, cotejarAlcance: cotejarConAlcance(proyecto.id) }),
    ...propias,
    ...adjuntos.herramientas,
    // Ver las hojas sirve también con un libro del chat. El alcance solo se propone desde el expediente.
    ...(abribles && adjuntos.documentos.length > 0 && { verHojasExcel: verHojasExcel(lectorDeLibros(abribles, { descargar: taller?.original, alAbrir: anotarHojas })) }),
    ...(conCodigo && taller && {
      ejecutarCodigo: herramientaCodigo(taller),
      ...herramientasCronograma(taller, historial.filter((m) => m.de === "equipo").map((m) => m.texto).join("\n")),
    }),
  };

  const mensajes: ModelMessage[] = [
    {
      role: "user",
      content: `${contexto}${web.conBusquedaWeb ? "" : "\n\nCon el proveedor actual no puedes buscar en internet: si hace falta un dato de internet, dilo."}\n\nEl equipo te va a escribir sobre el proyecto.`,
      providerOptions: CACHE,
    },
    { role: "assistant", content: "Listo, tengo el proyecto a la mano." },
    ...historial.map((m): ModelMessage => ({ role: m.de === "equipo" ? "user" : "assistant", content: m.texto })),
  ];
  const ultimo = mensajes.at(-1);
  if (ultimo && mensajes.length > 2) ultimo.providerOptions = CACHE;
  // Después de la caché, como la memoria: cambia cada vez que el equipo confirma algo.
  if (alcance) mensajes.push({ role: "user", content: alcance });
  if (memoria.texto) mensajes.push({ role: "user", content: memoria.texto });
  if (pantalla) mensajes.push({ role: "user", content: pantalla });
  if (adjuntos.mensaje) mensajes.push(adjuntos.mensaje);
  const senalados = notaSenalados(documentosSenalados(historial.findLast((m) => m.de === "equipo")?.texto ?? "", documentos));
  if (senalados) mensajes.push({ role: "user", content: senalados });
  // Sin la fecha, Hugo la inventa en las cartas y los informes.
  const hoy = `- Hoy es ${new Date().toLocaleDateString("es-CO", { dateStyle: "long", timeZone: "America/Bogota" })}.`;
  mensajes.push({ role: "user", content: [RECORDATORIO_TURNO, hoy, ...(conCodigo ? [RECORDATORIO_CODIGO] : [])].join("\n") });

  return propagateAttributes({ traceName: `conversar-${fase}`, sessionId: proyecto.id, ...(autor && { userId: autor }), tags: [fase] }, async (): Promise<SalidaFase> => {
    // Al cumplirse el tiempo se corta el trabajo, pero no el turno: lo que alcanzó a hacer se entrega.
    const sinTiempo = AbortSignal.timeout(Math.max(0, MAX_MS_TRABAJANDO - (Date.now() - empezo)));
    let seAcabo = false;
    /** Los pasos que terminó en todo el turno. Si el tiempo corta un stream, sus promesas se rechazan y solo queda esto. */
    const terminados: StepResult<ToolSet>[] = [];
    const comunes = {
      model: elegido.modelo,
      instructions: `${instrucciones}\n\n${REGLAS_COMUNES}\n\n${REGLAS_MEMORIA}\n\n${REGLA_ALCANCE}\n\n${REGLAS_DOCUMENTOS}\n\n${REGLA_LATEX}\n\n${REGLA_SIMULADOR}${conCodigo ? `\n\n${REGLA_CRONOGRAMA}${REGLA_CODIGO}` : ""}`,
      tools: controlarHerramientas(todas, { alLlamar }),
      abortSignal: abortSignal ? AbortSignal.any([abortSignal, sinTiempo]) : sinTiempo,
      onAbort: () => {
        seAcabo = true;
      },
      onStepEnd: (paso: StepResult<ToolSet>) => {
        terminados.push(paso);
        for (const s of paso.sources) if (s.sourceType === "url" && !paginas.has(s.url)) paginas.set(s.url, s.title ?? null);
      },
      maxOutputTokens: MAX_SALIDA_CON_DOCUMENTOS[elegido.esfuerzo],
      reasoning: elegido.esfuerzo,
      providerOptions: opcionesAnthropic({ effort: elegido.esfuerzo }),
    };

    let publicado = "";
    let ultimaVez = 0;
    const publicar = async (texto: string, forzar = false) => {
      if (!alEscribir || texto === publicado || (!forzar && Date.now() - ultimaVez < INTERVALO_MS)) return;
      publicado = texto;
      ultimaVez = Date.now();
      await alEscribir(texto);
    };

    let fallo: unknown = null;
    const enCurso: LlamadaHerramienta[] = [];
    // La respuesta al equipo: lo que escribe antes de una herramienta se
    // descarta si es un anuncio ("voy a buscar") y se conserva si ya contesta.
    // Las de `ACOMPANAN` suelen ir al final: lo escrito antes se conserva siempre.
    let respuesta = respuestaDelTurno();
    const correr = (previos: readonly ModelMessage[], cambios: Partial<Pick<typeof comunes, "reasoning" | "providerOptions">> = {}) => streamText({
      ...comunes,
      ...cambios,
      messages: [...mensajes, ...previos],
      stopWhen: [({ steps }) => steps.length >= tope(), ({ steps }) => contestoYSugirio(steps.at(-1))],
      prepareStep: ({ stepNumber }) => (stepNumber >= tope() - 1 ? { toolChoice: "none" as const } : {}),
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
        if (ACOMPANAN.has(chunk.toolName)) {
          respuesta.acompanar();
          return;
        }
        await publicar(respuesta.herramienta(), true);
        if (!alTrabajar) return;
        enCurso.push({ toolName: chunk.toolName, input: chunk.input });
        const pasos = pasosDeLlamadasFase(enCurso);
        await alTrabajar(frasesDeTrabajoFase({ pasos, paginas: [] }));
      },
      telemetry: { functionId: `conversar-${fase}` },
      onError: ({ error }) => {
        fallo = error;
      },
    });

    /**
     * Cierra un turno que no alcanzó a terminar: entrega lo que quedó listo y
     * pide una respuesta corta. Si tampoco alcanza para eso, la escribe el código.
     */
    const contestarSinTiempo = async (hechos: readonly ModelMessage[]): Promise<string> => {
      const entregarDevuelto = rescate.entregar;
      let rescatado = false;
      try {
        await entregarDevuelto?.();
        rescatado = entregarDevuelto !== null;
      } catch (err) {
        console.error("No se pudo rescatar el último Excel del turno:", err);
      }
      const archivos = descargas.entregados();
      const entregado = { archivos, rescatado };
      const conInicio = (texto: string) => (rescatado ? conInicioDeRescate(texto) : texto);
      const plazo = AbortSignal.timeout(Math.max(1_000, MAX_MS_CONTESTANDO - (Date.now() - empezo)));
      let escrito = "";
      let fin: string | undefined;
      const cierre = streamText({
        ...comunes,
        abortSignal: abortSignal ? AbortSignal.any([abortSignal, plazo]) : plazo,
        maxOutputTokens: MAX_SALIDA_SIN_TIEMPO,
        reasoning: elegido.esfuerzoMinimo,
        providerOptions: opcionesAnthropic({ effort: elegido.esfuerzoMinimo }),
        messages: [...mensajes, ...mensajesSinTiempo(hechos, entregado)],
        toolChoice: "none",
        onChunk: async ({ chunk }) => {
          if (chunk.type !== "text-delta") return;
          escrito += chunk.text;
          await publicar(conInicio(escrito));
        },
        onStepEnd: (paso) => {
          terminados.push(paso);
          fin = paso.finishReason;
        },
        telemetry: { functionId: `conversar-${fase}-sin-tiempo` },
        onError: ({ error }) => console.error("No se pudo escribir la respuesta de un turno sin tiempo:", error),
      });
      await cierre.consumeStream();
      abortSignal?.throwIfAborted();
      console.warn(`conversar-${fase}: el turno no alcanzó a terminar en ${Math.round((Date.now() - empezo) / 1000)} s y se entregó lo que había (${archivos.length} archivos, ${rescatado ? "con" : "sin"} rescate, cierre: ${fin ?? "cortado"})`);
      // Con el archivo ya entregado, seguir solo invita a dañarlo.
      opciones = yaEntrego(entregado) ? [] : [opcionSeguir(rescatado)];
      return fin === "stop" && escrito.trim() ? conInicio(escrito.trim()) : respuestaSinTiempo(entregado);
    };

    let turno = correr([]);
    await turno.consumeStream();
    abortSignal?.throwIfAborted();
    if (fallo) throw fallo;

    // Lo que alcanzó a hacer antes de un corte: sigue contando en la conversación, el trabajo y los tokens.
    let previos: ModelMessage[] = [];
    let pasosPrevios = 0;
    if (!seAcabo && (await turno.finishReason) === "length" && Date.now() - empezo < MAX_MS_PARA_RETOMAR) {
      // Se quedó sin espacio, casi siempre razonando: retoma una vez, con menos esfuerzo.
      previos = mensajesParaRetomar(await turno.responseMessages);
      pasosPrevios = terminados.length;
      respuesta = respuestaDelTurno();
      turno = correr(previos, { reasoning: elegido.esfuerzoMinimo, providerOptions: opcionesAnthropic({ effort: elegido.esfuerzoMinimo }) });
      await turno.consumeStream();
      abortSignal?.throwIfAborted();
      if (fallo) throw fallo;
    }

    const delTurno = terminados.slice(pasosPrevios);
    const ultimo = delTurno.at(-1);
    const fin = ultimo?.finishReason;
    // Si ya había contestado cuando se acabó el tiempo, su respuesta vale.
    const termino = fin === "stop" || (fin === "tool-calls" && contestoYSugirio(ultimo));
    // Una respuesta muy larga también se cierra así si ya había un archivo: antes se perdía.
    const quedoAlgo = rescate.entregar !== null || descargas.entregados().length > 0;
    const sinTerminar = !termino && (seAcabo || (fin === "length" && quedoAlgo));
    if (!sinTerminar) {
      if (fin === "length") throw new RespuestaFaseCortadaError();
      if (!termino || ultimo?.rawFinishReason === "pause_turn") {
        throw new Error(`El turno en el hilo de ${fase} terminó con finishReason=${fin}`);
      }
    }
    const hechos = [...previos, ...delTurno.flatMap((p) => p.response.messages)];
    anotarPaginas();

    let texto = sinTerminar ? await contestarSinTiempo(hechos) : respuesta.texto();
    if (!texto) {
      // Terminó con una herramienta y sin texto: se le pide la respuesta, ya sin herramientas.
      const cierre = streamText({
        ...comunes,
        messages: [
          ...mensajes,
          ...hechos,
          { role: "user", content: "Terminaste el trabajo de este turno. Escríbele al equipo tu respuesta con lo que encontraste y hiciste, con la fuente junto a cada dato." },
        ],
        toolChoice: "none",
        onChunk: async ({ chunk }) => {
          if (chunk.type !== "text-delta") return;
          texto += chunk.text;
          await publicar(texto);
        },
        telemetry: { functionId: `conversar-${fase}-cierre` },
        onError: ({ error }) => {
          fallo = error;
        },
      });
      await cierre.consumeStream();
      abortSignal?.throwIfAborted();
      if (fallo) throw fallo;
      if (!seAcabo && terminados.at(-1)?.finishReason === "length") throw new RespuestaFaseCortadaError();
      texto = seAcabo ? await contestarSinTiempo(hechos) : texto.trim();
    }
    const sinCumplir = () => Boolean(huboCambios && !huboCambios() && !accion() && anunciaCambios(texto));
    if (sinCumplir() && seAcabo) texto = `${texto}\n\n${NOTA_SIN_CAMBIOS}`;
    else if (sinCumplir()) {
      // Dijo que cambió algo y ninguna herramienta lo registró: una oportunidad más, con las mismas herramientas.
      const corregida = respuestaDelTurno();
      const pendientes = streamText({
        ...comunes,
        messages: [...mensajes, ...hechos, { role: "user", content: PEDIDO_CAMBIOS_PENDIENTES }],
        stopWhen: [isStepCount(MAX_PASOS_PENDIENTES), ({ steps }) => contestoYSugirio(steps.at(-1))],
        prepareStep: ({ stepNumber }) => (stepNumber >= MAX_PASOS_PENDIENTES - 1 ? { toolChoice: "none" as const } : {}),
        onChunk: async ({ chunk }) => {
          if (chunk.type === "text-delta") corregida.escribir(chunk.text);
          else if (chunk.type === "tool-call") {
            if (ACOMPANAN.has(chunk.toolName)) corregida.acompanar();
            else corregida.herramienta();
          }
        },
        telemetry: { functionId: `conversar-${fase}-pendientes` },
        onError: ({ error }) => {
          fallo = error;
        },
      });
      await pendientes.consumeStream();
      abortSignal?.throwIfAborted();
      if (fallo) throw fallo;
      if (!seAcabo && terminados.at(-1)?.finishReason === "length") throw new RespuestaFaseCortadaError();
      anotarPaginas();
      // Si el tiempo la cortó, vale la respuesta que ya estaba completa.
      if (!seAcabo) texto = corregida.texto() || texto;
      if (sinCumplir()) texto = `${texto}\n\n${NOTA_SIN_CAMBIOS}`;
      await publicar(texto, true);
    }
    const llamadas = terminados.flatMap(llamadasDelPaso);
    // Hugo ve el inventario del expediente, no su texto: una cita sin consultarlo no salió del documento.
    const aviso = texto ? avisoSinConsulta(texto, llamadas, documentos.filter((d) => !adjuntos.leidosDelExpediente.has(d)), conocidos, respaldo) : null;
    // Las cifras que solo recuerda: ni el contexto, ni el chat, ni una herramienta del turno las trae.
    // Una nota traída de Claude no respalda nada: nadie la comprobó.
    const conversado = historial.filter((m) => !esNotaExterna(m));
    const chat = conversado.map((m) => (m.de === "hugo" ? sinCifrasAvisadas(m.texto) : m.texto));
    const avisoMemoria = avisoCifrasDeMemoria(texto, memoria.resumen, [contexto, adjuntos.texto, ...chat], llamadas);
    // Con Claude la búsqueda ya trae el contenido de las páginas. Con los demás, solo un extracto: cuenta lo que leyó.
    const avisoWeb = avisoPaginasSinAbrir(texto, {
      abiertas: (web.local ? web.local.lecturas : paginas).keys(),
      llamadas,
      leido: [contexto, adjuntos.texto, ...historial.filter((m) => m.de !== "hugo").map((m) => m.texto)],
      anteriores: conversado.filter((m) => m.de === "hugo").map((m) => m.texto),
    });
    for (const nota of [aviso, avisoMemoria, avisoWeb]) if (nota) texto = `${texto}\n\n${nota}`;
    texto = descargas.conDescargas(texto);
    // Un mensaje en blanco no le sirve al equipo: falla el turno y se reintenta.
    if (!texto) throw new Error(`La respuesta en el hilo de ${fase} llegó sin texto`);
    await publicar(texto, true);
    const dejada = accion();

    return {
      texto,
      opciones: puedeIdear ? conOpcionIdear(texto, opciones) : esperaConfirmacion(dejada) ? opciones.filter((o) => !pideConfirmar(o)) : opciones,
      trabajo: { pasos: pasosDeLlamadasFase(llamadas), paginas: [...paginas].map(([url, titulo]) => ({ url, titulo })) },
      accion: dejada,
      medicion: {
        modelo: elegido.id,
        pasos: terminados.length,
        alTope: delTurno.length >= tope(),
        llamadas,
        tokens: {
          entrada: terminados.reduce((t, { usage: u }) => t + (u.inputTokens ?? 0), 0),
          cacheLectura: terminados.reduce((t, { usage: u }) => t + (u.inputTokenDetails?.cacheReadTokens ?? 0), 0),
          salida: terminados.reduce((t, { usage: u }) => t + (u.outputTokens ?? 0), 0),
        },
      },
    };
  });
}
