import "server-only";
import { indicacionesDe, type Pedido } from "../domain/pedidos";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, isStepCount, Output, streamText, type ModelMessage, type ToolSet } from "ai";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { leerMemoria } from "@/features/conversaciones/data/leer-memoria";
import { perfilSinCitas } from "@/features/ideacion/domain/citas";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import { textoInventario } from "@/features/expediente/domain/inventario";
import { herramientasBusquedaExpediente } from "@/features/expediente/server/herramientas-expediente";
import { expedienteBuscable, herramientaLeerDocumento } from "@/features/expediente/server/leer-documento-expediente";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { herramientasReferencia } from "@/features/referencia/server/herramientas-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { busquedaWeb, CACHE, modelo, nombreModelo, opcionesAnthropic } from "@/lib/ai/models";
import { restituirTildes } from "@/lib/ai/restituir-tildes";
import type { TablaDeDatos } from "@/db/schema";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { nombreCertificado, quienFirma, type TipoCertificado } from "../domain/catalogo";
import { certificadoRedactadoSchema, type SalidaCertificado } from "../schemas";
import { textoFiltro } from "../domain/anexo";
import { detectorDeBlancos } from "../domain/estructura";
import { errorDeNota } from "../domain/forma";
import { certificadoSinCuerpo } from "../domain/redactado";
import { type lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { columnasDelAlcance, textoCobertura } from "../domain/alcance-anexo";
import { herramientasTablas } from "./anexo-excel";

/** Pasos de lectura del expediente: cada búsqueda, tabla o lectura es uno. */
const MAX_PASOS = 28;

/** Búsquedas en internet por tipo de documento: el plan de desarrollo o el acto del POT. Cada una se cobra aparte. */
const MAX_BUSQUEDAS = 3;

/** Veces que se retoma un turno que la API pausó a mitad de las búsquedas. */
const MAX_REANUDACIONES = 2;

/** Cómo se escribe un documento del paquete. Las siguen Hugo y Claude. */
export const REGLAS_REDACCION = `- Toda tabla que salga de filas de un Excel (sedes por municipio, establecimientos, población, cantidades por sede) la armas con armarTabla sobre el anexo del proyecto o sobre otro libro del expediente, y en el numeral pones su ID en tablaDeDatos: el código pone las filas exactas. No copies a mano tablas largas. Si el documento es de un municipio, filtra con "{ambito}" para que la misma tabla sirva para todos. En una cotización no filtres por municipio: la tabla lleva todos.
- Lo que exige la norma está en la biblioteca: buscarEnReferencia y leerReferencia (el Anexo 6 de factibilidad OXI-R, el Manual Operativo y el Decreto Legislativo 1389 de 2026).
- El nombre del proyecto es el oficial de la MGA si el expediente o las indicaciones del equipo lo traen, con su código ID MGA. El nombre y el ID confirmados en la ficha maestra prevalecen sobre cualquier otra indicación. Incluye siempre la ficha con las etiquetas Nombre del proyecto (MGA) y Código ID MGA salvo en planes de vida y solicitudes de cotización.
- No inventes cifras, nombres de funcionarios, números de decretos, fechas, acuerdos ni planes. Lo que no tiene fuente va entre corchetes con lo que hay que poner, p. ej. "[número del decreto]" o "[Ordenanza No. ___ de 2024]", y se anota en pendientes. Lo que solo sabe la entidad (fecha de expedición, quién firma si el expediente no lo dice) también va entre corchetes.
- Si el expediente muestra un problema que puede tumbar el documento (soportes que no cuadran, activos con daño severo, cifras sin conciliar, una entidad evaluadora que no corresponde), dilo en la nota para la entidad con la cifra y el documento.
- Lo que la entidad debe revisar va solo en la nota para la entidad, nunca como un numeral ni dentro del texto que se firma.
- Escribe como un documento oficial colombiano: español formal, frases completas, cifras con punto de miles. Sin rayas ni punto y coma.`;

export const INSTRUCCIONES_HUGO = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de Obras por Impuestos en Colombia bajo la MGA. Redactas los documentos que debe firmar la entidad territorial del proyecto (gobernación, alcaldía, sus secretarías, las autoridades étnicas) para el expediente que se radica ante la Agencia de Renovación del Territorio (ART), y las solicitudes de cotización del estudio de mercado. Los escribes con lo que hay en el expediente del proyecto, como lo haría un estructurador que conoce el proyecto, para que la entidad solo revise, complete lo resaltado y firme.

Cómo trabajas:
- Primero lees. El contexto trae el inventario del expediente, no su texto. Busca con buscarEnExpediente, abre con leerDocumentoExpediente y lee las tablas completas con leerTablasExpediente. Para cualquier conteo, suma o porcentaje sobre filas usa calcularTablasExpediente o armarTabla y da su resultado: no cuentes tú. Para otras cuentas usa calcular.
${REGLAS_REDACCION}

Cuando termines de leer se te pedirá el documento en una estructura fija.`;

function hoy() {
  return new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" }).format(new Date());
}

/** Lo que pidió el equipo, la ficha maestra y el anexo del paquete. */
export function seccionesPaquete({ plan, cobertura: { alcance } }: Pick<InsumosCertificados, "plan" | "cobertura">, instrucciones: string | null | undefined): string[] {
  return [
    textoCobertura(alcance),
    instrucciones ? `=== INSTRUCCIONES DEL EQUIPO PARA EL PROYECTO ===\n${instrucciones}` : "",
    plan?.indicaciones ? `=== INDICACIONES DEL EQUIPO PARA ESTOS DOCUMENTOS ===\n${plan.indicaciones}` : "",
    plan?.fichaMaestra ? `=== FICHA MAESTRA DEL PAQUETE ===\nUsa estos valores comunes y sus fuentes en todos los documentos. No confundas totales del proyecto con cifras municipales. Señala las contradicciones en pendientes.\n${JSON.stringify(plan.fichaMaestra.datos)}` : "",
    plan?.fichaMaestra?.pendientes?.length ? `=== PENDIENTES DE TODO EL PROYECTO ===\nEl equipo ya los tiene anotados una vez para todo el paquete. No los repitas en los pendientes de un documento.\n${plan.fichaMaestra.pendientes.map((p) => `- ${p}`).join("\n")}` : "",
    plan?.anexo
      ? `=== ANEXO DEL PROYECTO ===\n${plan.anexo.titulo}. Sale de ${plan.anexo.documento} con las columnas ${[...plan.anexo.columnas, ...(plan.anexo.complemento?.columnas ?? [])].map((c) => c.titulo).concat(columnasDelAlcance(alcance)).join(", ")}${plan.anexo.columnaParaLaEntidad ? ` y ${plan.anexo.columnaParaLaEntidad}` : ""}.${plan.anexo.filtro?.length ? ` Trae solo los activos que cubre el proyecto (${textoFiltro(plan.anexo)}). El libro tiene más filas: no uses sus totales como cifra del proyecto.` : ""} Es el origen null de armarTabla y todos los documentos remiten a él.${plan.resumen ? `\nLo que Hugo vio al armarlo: ${plan.resumen}` : ""}`
      : "El proyecto no tiene anexo definido: arma las tablas con los libros del expediente como origen.",
  ];
}

/** Lo que Hugo sabe del proyecto: la ficha, la idea, el presupuesto, el expediente, la biblioteca y el anexo del paquete. */
export async function contextoProyecto(insumos: InsumosCertificados) {
  const { proyecto, documentos, idea, presupuesto } = insumos;
  const [memoria, indice] = await Promise.all([leerMemoria(proyecto.id), obtenerIndice()]);
  return [
    textoFicha(proyecto),
    idea ? `=== IDEA APROBADA ===\n${JSON.stringify(perfilSinCitas(idea), null, 2)}` : "No hay una idea aprobada: trabaja con la ficha y el expediente.",
    presupuesto?.presupuesto
      ? `=== PRESUPUESTO ARMADO ===\n${textoPresupuesto({ presupuesto: presupuesto.presupuesto, cronograma: presupuesto.cronograma, opcion: proyecto.opcion, fase: proyecto.fase, tipologia: proyecto.tipologia })}`
      : "El proyecto todavía no tiene presupuesto armado en la app.",
    ...seccionesPaquete(insumos, memoria.instrucciones),
    `=== EXPEDIENTE (inventario) ===\n${textoInventario(documentos)}`,
    `=== BIBLIOTECA (índice) ===\n${indiceParaPrompt(indice, { uso: "chat", modalidad: proyecto.modalidad, catalogo: catalogoDe(proyecto), linea: proyecto.lineaInversion })}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** El documento que Hugo redacta, con los ámbitos que lleva. */
export function textoTipo(insumos: InsumosCertificados, tipo: TipoCertificado, pedidos: readonly Pedido[], otros: readonly TipoCertificado[]) {
  const { proyecto } = insumos;
  const conAmbito = tipo.alcance !== "proyecto";
  return [
    `=== EL DOCUMENTO QUE REDACTAS: ${tipo.nombre} ===`,
    conAmbito
      ? `Va uno por cada ámbito. Lees una vez y después se te pide cada uno:\n${pedidos.map((p) => `- ${nombreCertificado(tipo, p.ambito)}. Lo firma: ${quienFirma(tipo, proyecto, p.ambito)}${p.motivo ? ` Por qué va: ${p.motivo}` : ""}`).join("\n")}`
      : `Lo firma: ${quienFirma(tipo, proyecto)}`,
    `Lo que exige la norma: ${tipo.requisito}`,
    `Cómo se redacta:\n${tipo.guia}`,
    ...indicacionesDe(tipo, pedidos),
    otros.length ? `Los otros documentos del paquete, para no repetir lo que va en ellos: ${otros.map((o) => o.nombre).join(", ")}.` : "",
    `Fecha de hoy: ${hoy()}. La fecha de expedición la pone la entidad.`,
  ]
    .filter(Boolean)
    .join("\n");
}

type Lector = ReturnType<typeof lectorDeLibros>;

/** Las herramientas de un tipo: las mismas al leer y al escribir, porque la conversación trae sus llamadas. */
function herramientasDe(insumos: InsumosCertificados, leerLibro: Lector) {
  const { proyecto, documentos, plan } = insumos;
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  const tablas = herramientasTablas(leerLibro, plan?.anexo ?? null, insumos.cobertura);
  const herramientas: ToolSet = {
    ...herramientasBusquedaExpediente(expedienteBuscable(documentos)),
    leerDocumentoExpediente: herramientaLeerDocumento(documentos),
    ...herramientasReferencia({ modalidad: proyecto.modalidad }),
    calcular: herramientaCalcular,
    ...tablas.herramientas,
    ...web.herramientas,
  };
  return { herramientas, tablas: tablas.tablas };
}

type Uso = { entrada: number; salida: number };

const sumar = (uso: Uso, u: { inputTokens?: number; outputTokens?: number }) => {
  uso.entrada += u.inputTokens ?? 0;
  uso.salida += u.outputTokens ?? 0;
};

export type LecturaCertificado = {
  mensajes: ModelMessage[];
  /** Las tablas que Hugo armó con armarTabla, por su ID. */
  tablas: Record<string, TablaDeDatos>;
  usage: Uso;
};

/**
 * Hugo lee el expediente para un tipo de documento: busca, abre tablas y arma
 * las del documento. La lectura sirve para todos los ámbitos del tipo (los
 * doce alcaldes se escriben con una sola lectura).
 */
export async function leerParaCertificado({
  insumos,
  tipo,
  pedidos,
  otros,
  leerLibro,
  fijas = "",
  abortSignal,
}: {
  insumos: InsumosCertificados;
  tipo: TipoCertificado;
  pedidos: readonly Pedido[];
  otros: readonly TipoCertificado[];
  leerLibro: Lector;
  /** Lo que el código ya armó para el documento, para que Hugo no lo repita. */
  fijas?: string;
  abortSignal?: AbortSignal;
}): Promise<LecturaCertificado> {
  const { herramientas, tablas } = herramientasDe(insumos, leerLibro);
  return propagateAttributes({ traceName: "leer-certificado", sessionId: insumos.proyecto.id, tags: ["certificados", tipo.id] }, async () => {
    const usage = { entrada: 0, salida: 0 };
    const mensajes: ModelMessage[] = [
      {
        role: "user",
        content: `${await contextoProyecto(insumos)}\n\n${textoTipo(insumos, tipo, pedidos, otros)}${fijas ? `\n\n${fijas}` : ""}\n\nLee en el expediente lo que necesitas y arma las tablas del documento.`,
      },
    ];
    for (let intento = 0; intento <= MAX_REANUDACIONES; intento++) {
      const lectura = await generateText({
        model: await modelo("formulador"),
        instructions: INSTRUCCIONES_HUGO,
        messages: mensajes,
        tools: herramientas,
        stopWhen: isStepCount(MAX_PASOS),
        maxOutputTokens: 12_000,
        abortSignal,
        providerOptions: opcionesAnthropic({ effort: "medium" }),
        telemetry: { functionId: "redactar-certificado-lectura" },
      });
      sumar(usage, lectura.totalUsage);
      mensajes.push(...lectura.response.messages);
      if (lectura.rawFinishReason !== "pause_turn") break;
    }
    return { mensajes, tablas: tablas(), usage };
  });
}

/** Las tablas que Hugo armó al leer, para que las cite por su ID y no por el nombre del anexo. */
export const tablasArmadas = (tablas: LecturaCertificado["tablas"]) =>
  Object.entries(tablas)
    .map(([id, t]) => `${id} (${t.columnas.map((c) => c.titulo).join(", ")})`)
    .join(". ");

function pedidoDocumento(tipo: TipoCertificado, pedido: Pedido, tablas: LecturaCertificado["tablas"], fijas: string) {
  const cual = tipo.alcance === "proyecto" ? "el documento" : `${nombreCertificado(tipo, pedido.ambito)} (ámbito: ${pedido.ambito})`;
  return `Terminaste de leer. Entrega ${cual} completo con lo que encontraste. Usa solo lo que leíste en esta conversación, en el contexto o en las indicaciones: lo demás va entre corchetes y en pendientes. Las cifras son las que devolvieron armarTabla, calcularTablasExpediente o calcular${tipo.alcance === "proyecto" ? "" : `, para ${pedido.ambito}`}. ${tipo.id === "precios" ? "" : `Las tablas que armaste van por su ID en tablaDeDatos${Object.keys(tablas).length ? `, y son estas: ${tablasArmadas(tablas)}` : ""}. `}${tipo.numerales ? `El documento lleva estos numerales, en este orden y con su número en el título: ${tipo.numerales.map((n, i) => `${i + 1}. ${n}`).join(", ")}. ` : ""}Cada numeral lleva su texto completo: un documento sin cuerpo no sirve. En fuentes van los nombres exactos de los documentos del expediente que usaste.${pedido.indicaciones ? `\n\nCumple lo que el equipo pidió para este documento. Si dos indicaciones se contradicen, vale la última:\n${pedido.indicaciones}` : ""}${fijas ? `\n\n${fijas}` : ""}`;
}

export type CertificadoDeHugo = SalidaCertificado & { modelo: string; usage: Uso };

/**
 * Vuelve a escribir solo la nota para la entidad, cuando llegó casi vacía o es
 * un informe. Una llamada corta con lo que ya se sabe del documento, sin
 * rehacerlo. Null si no quedó mejor.
 */
export async function reescribirNota({ insumos, nota, pendientes, abortSignal }: { insumos: InsumosCertificados; nota: string; pendientes: readonly string[]; abortSignal?: AbortSignal }) {
  return propagateAttributes({ traceName: "nota-certificado", sessionId: insumos.proyecto.id, tags: ["certificados"] }, async () => {
    const salida = await generateText({
      model: await modelo("formulador"),
      instructions:
        "Escribes la nota que acompaña un certificado para la entidad que lo firma: lo que debe revisar o conseguir antes de firmar. Un solo párrafo de entre 500 y 1.200 caracteres, con lo más importante primero y sus cifras. Usa solo lo que se te da, sin agregar datos ni cambiar cifras. No repitas el documento, no enumeres sedes, no hables de otros certificados ni de quién redactó. Español formal, sin markdown, sin rayas ni punto y coma. Responde solo con la nota.",
      prompt: `=== NOTA ACTUAL ===\n${nota.trim() || "(vacía)"}\n\n=== PENDIENTES DEL DOCUMENTO ===\n${pendientes.map((p) => `- ${p}`).join("\n") || "(ninguno)"}`,
      maxOutputTokens: 1_500,
      abortSignal,
      providerOptions: opcionesAnthropic({ effort: "low" }),
      telemetry: { functionId: "nota-certificado" },
    });
    return {
      nota: salida.finishReason === "stop" && !errorDeNota(salida.text) ? salida.text.trim() : null,
      usage: { entrada: salida.totalUsage.inputTokens ?? 0, salida: salida.totalUsage.outputTokens ?? 0 },
    };
  });
}

/** Lo que el control del código encontró en una entrega de Hugo, para que la corrija. */
export type Correccion = { anterior: SalidaCertificado; errores: string[]; datos: string[] };

function pedidoCorreccion({ errores, datos }: Correccion, tipo: TipoCertificado) {
  const lista = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  return `El control del código revisó el documento que entregaste y encontró esto:\n${lista(errores)}${datos.length ? `\n\nDatos confirmados:\n${lista(datos)}` : ""}\n\nEntrega el documento completo otra vez con estos errores corregidos y lo demás igual. Ajusta también las cifras del texto que dependen de ellos. En la ficha van el nombre del proyecto y el código ID MGA como los dan los datos confirmados. Las cifras de sedes o activos son las del anexo.${tipo.id === "precios" ? "" : " La tabla de sedes va por su ID en tablaDeDatos y el código la filtra por el municipio del documento."}`;
}

/** Veces que se pide un documento si el modelo se queda escribiendo espacios. */
const MAX_ENTREGAS = 2;

/**
 * Pide la salida estructurada por partes. Un modelo puede dejar de escribir y
 * mandar espacios hasta agotar el límite: se corta apenas pasa y se pide otra vez.
 */
async function entregarDocumento({ mensajes, herramientas, functionId, abortSignal }: { mensajes: ModelMessage[]; herramientas: ToolSet; functionId: string; abortSignal?: AbortSignal }) {
  for (let entrega = 1; entrega <= MAX_ENTREGAS; entrega++) {
    const corte = new AbortController();
    const enBlanco = detectorDeBlancos();
    let fallo: unknown = null;
    const salida = streamText({
      model: await modelo("formulador"),
      instructions: INSTRUCCIONES_HUGO,
      messages: mensajes,
      tools: herramientas,
      toolChoice: "none",
      output: Output.object({ schema: certificadoRedactadoSchema }),
      maxOutputTokens: 24_000,
      abortSignal: abortSignal ? AbortSignal.any([abortSignal, corte.signal]) : corte.signal,
      providerOptions: opcionesAnthropic({ effort: "low" }),
      telemetry: { functionId },
      onError: ({ error }) => {
        fallo = error;
      },
    });
    for await (const parte of salida.textStream) {
      if (!enBlanco(parte)) continue;
      corte.abort();
      break;
    }
    abortSignal?.throwIfAborted();
    if (corte.signal.aborted) {
      console.warn(`${functionId}: el modelo se quedó escribiendo espacios (entrega ${entrega} de ${MAX_ENTREGAS})`);
      continue;
    }
    if (fallo) throw fallo;
    const finishReason = await salida.finishReason;
    if (finishReason !== "stop") throw new Error(`El documento terminó con finishReason=${finishReason}`);
    // Los nombres de los archivos y de quien firma quedan como están en el expediente.
    const { valor: output } = await restituirTildes(await salida.output, { omitir: ["fuentes", "tablaDeDatos", "clase", "nombre"], abortSignal });
    return { output, uso: await salida.totalUsage };
  }
  throw new Error("Hugo no terminó de escribir el documento. Vuelve a redactarlo.");
}

/**
 * Hugo entrega un documento con lo que leyó, en una llamada aparte con salida
 * estructurada. La conversación de lectura va en caché: escribir los doce
 * alcaldes cuesta poco más que escribir uno.
 */
export async function escribirCertificado({
  insumos,
  tipo,
  pedido,
  lectura,
  leerLibro,
  fijas = "",
  correccion,
  abortSignal,
}: {
  insumos: InsumosCertificados;
  tipo: TipoCertificado;
  pedido: Pedido;
  lectura: LecturaCertificado;
  leerLibro: Lector;
  fijas?: string;
  correccion?: Correccion;
  abortSignal?: AbortSignal;
}): Promise<CertificadoDeHugo> {
  const { herramientas } = herramientasDe(insumos, leerLibro);
  const mensajes = lectura.mensajes.map((m, i) => (i === lectura.mensajes.length - 1 ? ({ ...m, providerOptions: CACHE } as ModelMessage) : m));
  return propagateAttributes({ traceName: "escribir-certificado", sessionId: insumos.proyecto.id, tags: ["certificados", tipo.id] }, async () => {
    const salida = await entregarDocumento({
      mensajes: [
        ...mensajes,
        { role: "user", content: pedidoDocumento(tipo, pedido, lectura.tablas, fijas) },
        ...(correccion
          ? [
              { role: "assistant" as const, content: JSON.stringify(correccion.anterior) },
              { role: "user" as const, content: pedidoCorreccion(correccion, tipo) },
            ]
          : []),
      ],
      herramientas,
      functionId: correccion ? "corregir-certificado" : "redactar-certificado",
      abortSignal,
    });
    if (certificadoSinCuerpo(salida.output.certificado)) throw new Error("Hugo entregó el documento sin contenido.");

    const nombres = new Set(insumos.documentos.map((d) => d.nombre));
    return {
      ...salida.output,
      fuentes: [...new Set(salida.output.fuentes.filter((f) => nombres.has(f)))],
      modelo: await nombreModelo("formulador"),
      usage: { entrada: salida.uso.inputTokens ?? 0, salida: salida.uso.outputTokens ?? 0 },
    };
  });
}
