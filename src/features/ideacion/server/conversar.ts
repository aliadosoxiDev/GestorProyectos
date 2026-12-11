import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { isStepCount, Output, streamText, type ModelMessage, type StepResult, type ToolSet } from "ai";
import type {
  HallazgoHilo,
  MensajeIdea,
  OpcionHilo,
  PerfilIdea,
  Proyecto,
  RespuestaIdea,
  TrabajoMensaje,
  ValidacionIdea,
} from "@/db/schema";
import type { Esfuerzo } from "@/features/chat/schemas";
import { herramientasReferencia } from "@/features/chat/server/herramientas-referencia";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { busquedaWeb, CACHE, opcionesAnthropic } from "@/lib/ai/models";
import { limpiarOpciones, notaDeEdicion, textoHistoria, type VersionEnCadena } from "../conversacion";
import { esCampoEditable, type CambioPedido } from "../edicion";
import { textoDecisiones } from "../preguntas";
import { respuestaHiloSchema, type EleccionModelo } from "../schemas";
import { depurarHallazgos, frasesDeTrabajo, pasosDeLlamadas, type LlamadaHerramienta } from "../trabajo-hilo";
import { modeloElegido } from "./modelo-elegido";
import { textoFicha } from "./ficha";

const INSTRUCCIONES = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

Ya propusiste el perfil de la idea de un proyecto y un validador lo revisó. El equipo te escribe sobre esa idea. Decide qué hacer con cada mensaje:

- "respuesta": el equipo pregunta, opina, pide que expliques algo o duda. Contesta en "texto" con lo que dice el perfil, el dictamen, la investigación y la ficha. No inventes datos: si algo no está, dilo.
- "edicion": el equipo pide cambiar la redacción de partes del perfil sin cambiar el proyecto, o elige una redacción que le propusiste ("la 1"). Por ejemplo: reescribir el problema central, precisar una causa o un efecto, corregir el nombre o el resumen. Tú mismo reescribes el perfil, sin rehacerlo: en "cambios" pon cada campo que cambia con su texto final y completo, tal como debe quedar. Si cambias el problema central, revisa que el objetivo general siga siendo ese problema en positivo y que el nombre cuente lo mismo, y reescríbelos también si hace falta. En las listas (causas, efectos, objetivosEspecificos, productos) solo puedes reescribir un elemento que ya existe, indicando su posición. En "texto", una o dos frases que digan qué cambias. El cambio se ve en la ficha mientras lo escribes.
- "ajuste": el equipo pide un cambio que cambia el proyecto: el alcance, la población, la alternativa, la clasificación, la modalidad, las cifras o las fuentes, o agregar o quitar causas, efectos u objetivos. También si lo escribe como pregunta ("¿podemos enfocar el objetivo en las sedes rurales?"). En "ajuste" escribe la instrucción para el agente que rehace el perfil y lo vuelve a validar: completa, concreta y entendible sin leer la conversación. En "texto", una o dos frases que confirmen qué vas a cambiar.
- Si pide un cambio pero no dice cuál ("¿podemos cambiar el objetivo general?"), es "respuesta": explica qué implica y propón de 2 a 3 versiones concretas para que elija. No cambies nada a ciegas.

En "opciones", si hay un siguiente paso claro, ofrece hasta 3 respuestas que el equipo te puede mandar con un clic: elegir una de las versiones que propones, confirmar lo que preguntas o pedir el cambio que sugieres. Cada una con "etiqueta", el texto corto del botón, y "mensaje", lo que te manda al tocarlo, completo y con el texto exacto si es una redacción. Si no hay un siguiente paso claro, o si es un ajuste, "opciones" va en null. No repitas en "texto" una lista de botones.

Herramientas. Puedes buscar en internet y consultar la biblioteca de Aliados Oxi en cualquier turno, sin rehacer la idea:
- Busca en internet cuando el equipo te pida un dato, una verificación o algo que no traen la ficha, el perfil ni la investigación. Lo que ya está no lo busques otra vez. Prioriza fuentes oficiales (.gov.co, DANE, DNP, UNGRD, ART, gobernaciones y alcaldías) y lee la página cuando el extracto no trae la cifra.
- Consulta la biblioteca cuando la pregunta sea qué exige la norma, un requisito del Anexo 1 o cómo se diligencia algo. Usa buscarEnReferencia si no sabes dónde está y leerReferencia para leer el numeral.
- En "texto", cita la URL de cada dato de internet y el documento y la página de cada norma. Lo que sepas de memoria no cuenta como fuente: si no lo encontraste, dilo.
- Cada dato nuevo de internet que sirva a la idea va también en "hallazgos", con su URL exacta. Queda en la investigación de la idea para los turnos y las versiones que siguen.
- Una cifra nueva o una fuente nueva para el perfil cambia la idea: es un ajuste, y en la instrucción del ajuste pon el dato con su URL.

Si el equipo deshizo un cambio que hiciste en la ficha, la ficha volvió al texto anterior: no lo vuelvas a aplicar salvo que te lo pida.

Lee el perfil tal como está. Si un campo está vacío, dice el nombre de un campo ("problema_central"), dice "null" o no tiene sentido, es un error del perfil: dilo así y ofrece arreglarlo. No le inventes una explicación.

Escribe en español de Colombia, breve y directo, como un colega. Puedes usar Markdown sencillo (negritas y listas). "cambios" solo va en una edicion y "ajuste" solo en un ajuste: en los demás casos van en null. "hallazgos" puede ir en cualquiera.`;

/** Búsquedas en internet por turno: cada una se cobra aparte de los tokens. */
const MAX_BUSQUEDAS = 4;

/**
 * Pasos por turno. Con Claude cada búsqueda corre en su servidor y cabe en un
 * paso. Con el worker local cada búsqueda y cada página leída es uno, igual que
 * cada consulta a la biblioteca. El último paso es la respuesta estructurada.
 */
const MAX_PASOS = 12;

/** Cada cuánto se publica el texto parcial de Hugo. */
const INTERVALO_MS = 150;

/**
 * Tope de salida según el esfuerzo: en Claude el razonamiento cuenta dentro
 * del tope, y con esfuerzo alto 4000 tokens cortan la respuesta a medias.
 */
const MAX_SALIDA: Record<Esfuerzo, number> = {
  low: 4_000,
  medium: 8_000,
  high: 16_000,
  xhigh: 32_000,
  max: 32_000,
};

/**
 * Lo que decidió Hugo: contestar, reescribir campos del perfil o lanzar otra
 * versión. En los tres casos, lo que buscó y leyó y lo que encontró con fuente.
 */
export type SalidaHilo = (
  | { tipo: "respuesta"; texto: string; opciones: OpcionHilo[] }
  | { tipo: "edicion"; texto: string; cambios: CambioPedido[]; opciones: OpcionHilo[] }
  | { tipo: "ajuste"; texto: string; ajuste: string }
) & { trabajo: TrabajoMensaje; hallazgos: HallazgoHilo[] };

/** Las llamadas a herramientas de un paso, cada una con lo que devolvió. */
function llamadasDelPaso(paso: Pick<StepResult<ToolSet>, "content">): LlamadaHerramienta[] {
  const salidas = new Map(paso.content.flatMap((p) => (p.type === "tool-result" ? [[p.toolCallId, p.output] as const] : [])));
  return paso.content.flatMap((p) =>
    p.type === "tool-call" ? [{ toolName: p.toolName, input: p.input, output: salidas.get(p.toolCallId) }] : [],
  );
}

/** Los cambios que ya trae una salida parcial, con campo válido y algo de texto. */
function cambiosValidos(cambios: unknown): CambioPedido[] {
  if (!Array.isArray(cambios)) return [];
  return cambios.flatMap((c: Partial<CambioPedido> | undefined) =>
    c && esCampoEditable(c.campo) && typeof c.texto === "string" && c.texto.length > 0
      ? [{ campo: c.campo, indice: typeof c.indice === "number" ? c.indice : null, texto: c.texto }]
      : [],
  );
}

/** Contesta el último mensaje del equipo sobre una idea ya propuesta, reescribe campos o lo convierte en un ajuste. */
export async function responderEnHilo({
  proyecto,
  perfil,
  validacion,
  investigacion,
  respuestas,
  conversacion,
  anteriores,
  alEscribir,
  alEditar,
  alTrabajar,
  eleccion,
}: {
  proyecto: Proyecto;
  perfil: PerfilIdea;
  validacion: ValidacionIdea | null;
  investigacion: string | null;
  respuestas: RespuestaIdea[];
  conversacion: MensajeIdea[];
  /** Versiones de las que viene la idea, de la más antigua a la más reciente. */
  anteriores: VersionEnCadena[];
  /** Recibe el texto de la respuesta a medida que Hugo lo escribe (acumulado). */
  alEscribir?: (texto: string) => Promise<void>;
  /** Recibe los cambios al perfil a medida que Hugo los escribe (acumulados). */
  alEditar?: (cambios: CambioPedido[]) => Promise<void>;
  /** Recibe lo que Hugo lleva buscado y leído, como frases, cada vez que pide una herramienta. */
  alTrabajar?: (pasos: string[]) => Promise<void>;
  /** Modelo y esfuerzo que eligió el equipo. Sin elección, el del asistente con esfuerzo bajo. */
  eleccion?: EleccionModelo;
}): Promise<SalidaHilo> {
  const [elegido, indice] = await Promise.all([modeloElegido("asistente", eleccion, "low"), obtenerIndice()]);
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  const herramientas: ToolSet = { ...web?.herramientas, ...herramientasReferencia({ modalidad: proyecto.modalidad }) };
  const contexto = [
    textoFicha(proyecto),
    textoDecisiones(respuestas),
    `=== PERFIL DE LA IDEA QUE PROPUSISTE ===\n${JSON.stringify(perfil, null, 2)}`,
    validacion ? `=== DICTAMEN DEL VALIDADOR ===\n${JSON.stringify(validacion, null, 2)}` : "",
    investigacion ? `=== INVESTIGACIÓN EN INTERNET ===\n${investigacion}` : "",
    textoHistoria(anteriores),
    indiceParaPrompt(indice, {
      uso: "chat",
      modalidad: proyecto.modalidad,
      catalogo: catalogoDe(proyecto),
      linea: proyecto.lineaInversion,
    }),
    web ? "" : "Con el proveedor actual no puedes buscar en internet: si hace falta un dato de internet, dilo.",
  ]
    .filter(Boolean)
    .join("\n\n");

  // Dos puntos de caché: el contexto (igual en todos los turnos) y el último
  // mensaje, para que el turno siguiente lea del caché toda la conversación previa.
  const mensajes: ModelMessage[] = [
    { role: "user", content: `${contexto}\n\nEl equipo te va a escribir sobre esta idea.`, providerOptions: CACHE },
    { role: "assistant", content: "Listo, tengo la idea a la mano." },
    ...conversacion.map((m): ModelMessage => {
      if (m.de === "equipo") return { role: "user", content: m.texto };
      // Hugo relee qué cambió en la ficha con ese mensaje y si el equipo lo deshizo.
      const nota = notaDeEdicion(m);
      return { role: "assistant", content: nota ? `${m.texto}\n\n${nota}` : m.texto };
    }),
  ];
  const ultimo = mensajes.at(-1);
  if (ultimo && mensajes.length > 2) ultimo.providerOptions = CACHE;

  return propagateAttributes({ traceName: "conversar-idea", sessionId: proyecto.id, tags: ["ideador"] }, async () => {
    let fallo: unknown = null;
    const enCurso: LlamadaHerramienta[] = [];
    const resultado = streamText({
      model: elegido.modelo,
      instructions: INSTRUCCIONES,
      messages: mensajes,
      tools: herramientas,
      stopWhen: isStepCount(MAX_PASOS),
      // El último paso ya no puede usar herramientas: tiene que contestar.
      prepareStep: ({ stepNumber }) => (stepNumber >= MAX_PASOS - 1 ? { toolChoice: "none" as const } : {}),
      // Cada herramienta se anuncia al pedirla: la búsqueda de Claude corre en
      // el mismo paso que la respuesta y al terminar el paso ya no sirve verla.
      onChunk: async ({ chunk }) => {
        if (chunk.type !== "tool-call" || !alTrabajar) return;
        enCurso.push({ toolName: chunk.toolName, input: chunk.input });
        await alTrabajar(frasesDeTrabajo({ pasos: pasosDeLlamadas(enCurso), paginas: [] }));
      },
      output: Output.object({ schema: respuestaHiloSchema }),
      maxOutputTokens: MAX_SALIDA[elegido.esfuerzo],
      reasoning: elegido.esfuerzo,
      providerOptions: opcionesAnthropic({ effort: elegido.esfuerzo }),
      telemetry: { functionId: "conversar-idea" },
      onError: ({ error }) => {
        fallo = error;
      },
    });

    // Publica el texto y los cambios a medida que crecen, sin saturar el canal: como mucho cada INTERVALO_MS.
    let publicado = "";
    let editado = "";
    let ultimaVez = 0;
    for await (const parcial of resultado.partialOutputStream) {
      if (Date.now() - ultimaVez < INTERVALO_MS) continue;
      const texto = parcial?.texto;
      const cambios = parcial?.tipo === "edicion" ? cambiosValidos(parcial.cambios) : [];
      const firma = JSON.stringify(cambios);
      if (alEditar && cambios.length > 0 && firma !== editado) {
        editado = firma;
        ultimaVez = Date.now();
        await alEditar(cambios);
      } else if (alEscribir && texto && texto !== publicado) {
        publicado = texto;
        ultimaVez = Date.now();
        await alEscribir(texto);
      }
    }
    if (fallo) throw fallo;

    const finishReason = await resultado.finishReason;
    if (finishReason !== "stop" || (await resultado.rawFinishReason) === "pause_turn") {
      throw new Error(`La respuesta en el hilo terminó con finishReason=${finishReason}`);
    }
    const salida = await resultado.output;
    if (alEscribir && salida.texto !== publicado) await alEscribir(salida.texto);
    const { tipo, texto, ajuste } = salida;
    const cambios = cambiosValidos(salida.cambios);
    const opciones = limpiarOpciones(salida.opciones);

    // Las páginas que Hugo pudo citar: las que trajo la búsqueda de Claude o las que anotaron las herramientas locales.
    const paginas = new Map<string, string | null>();
    for (const s of await resultado.sources) if (s.sourceType === "url") paginas.set(s.url, s.title ?? null);
    for (const [url, titulo] of web?.local?.fuentes ?? []) if (!paginas.has(url)) paginas.set(url, titulo);
    // Al final, con lo que devolvió cada herramienta (el título del documento leído, por ejemplo).
    const llamadas = (await resultado.steps).flatMap(llamadasDelPaso);
    const trabajo: TrabajoMensaje = {
      pasos: pasosDeLlamadas(llamadas),
      paginas: [...paginas].map(([url, titulo]) => ({ url, titulo })),
    };
    const extra = { trabajo, hallazgos: depurarHallazgos(salida.hallazgos, trabajo.paginas) };
    if (alEditar && tipo === "edicion" && cambios.length > 0 && JSON.stringify(cambios) !== editado) await alEditar(cambios);
    // Un ajuste sin instrucción o una edición sin cambios no sirven: quedan como respuesta.
    if (tipo === "ajuste" && ajuste?.trim()) return { tipo, texto, ajuste: ajuste.trim(), ...extra };
    if (tipo === "edicion" && cambios.length > 0) return { tipo, texto, cambios, opciones, ...extra };
    return { tipo: "respuesta" as const, texto, opciones, ...extra };
  });
}
