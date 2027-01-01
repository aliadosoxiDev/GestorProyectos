import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, Output, type FilePart, type TextPart } from "ai";
import type { z } from "zod";
import type { Cronograma, PerfilIdea, Presupuesto, Proyecto } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import { nombreTipologia } from "@/features/catalogos/tipologias";
import { lineasIdentidad } from "@/features/proyectos/domain/identidad";
import { entradasExpediente } from "@/features/expediente/server/textos-expediente";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { partesDeReferencia, seleccionarReferencia } from "@/features/referencia/server/referencia";
import { CACHE, CACHE_1H, modelo, nombreModelo, opcionesAnthropic, presupuestoExpediente } from "@/lib/ai/models";
import { errorDeContexto, partesDeExpediente } from "@/lib/ai/partes-documento";
import { descargarDocumento } from "@/lib/storage";
import type { InsumosPresupuesto } from "../data/obtener-insumos-presupuesto";
import { propuestaPresupuestoSchema } from "../domain/propuesta";
import { propuestaCronogramaSchema } from "../domain/propuesta-cronograma";
import { codigoDeBase, propuestaRiesgosSchema } from "../domain/propuesta-riesgos";
import { calcularPresupuesto, TOPE_CONTINGENTE } from "../domain/calculo";
import { pesos } from "../domain/pesos";
import { basesContingente, EVENTOS_CONTINGENTE, FAMILIAS_CONTINGENTE, type BaseContingente } from "../domain/riesgos";
import { textoPresupuesto } from "../texto-agentes";

/**
 * Lo que lee el presupuestador de la biblioteca: la norma de la modalidad (el
 * Anexo 1 solo en la sección de la línea), la estructura de costos de la
 * opción, las plantillas y los ejemplos de presupuesto y de cronograma y el
 * modelo de certificado de precios unitarios. Los textos se filtran aquí y no en el índice para no
 * tocar lo que reciben los demás agentes.
 */
export const REFERENCIA_PRESUPUESTO = new Set([
  "anexo-1-requisitos-viabilidad",
  "manual-operativo-oxi",
  "manual-operativo-oxi-r",
  "decreto-1389-2026",
  "anexo-13-estructura-costos-fiducia",
  "anexo-23-estructura-costos-convenio",
  "plantilla-presupuesto",
  "ejemplo-presupuesto",
  "certificado-precios-unitarios",
  "plantilla-cronograma",
  "ejemplo-cronograma",
]);

/** Parte de la ventana que puede ocupar la biblioteca. El resto es para el expediente. */
const PROPORCION_REFERENCIA = 0.3;

export const INSTRUCCIONES = `Eres el presupuestador de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

Tu trabajo es armar el presupuesto y el cronograma del proyecto. El presupuesto lleva la estructura de la plantilla de Aliados Oxi: componentes con sus ítems, y los costos transversales (gerencia, pólizas, encargo fiduciario, interventoría y rubro contingente). No calculas totales: el código hace todas las cuentas con las fórmulas de la plantilla. Tú propones las partidas y dices de dónde sale cada cifra.

Qué se presupuesta:
- En prefactibilidad, los estudios y diseños que faltan para estructurar el proyecto (topografía, suelos, diseños, diagnósticos y lo que pida el Anexo 1 para la línea y la tipología), no la obra ni la dotación. Si es una dotación y el expediente ya trae cotizaciones de los bienes, dilo en la primera observación: con esta fase los bienes quedan por fuera y el equipo puede cambiarla a factibilidad para incluirlos.
- En factibilidad, el proyecto completo, ítem por ítem.
- Los componentes son los productos de la alternativa de la ficha, con los mismos nombres, para que el presupuesto, la cadena de valor de la MGA y el documento técnico coincidan. Si el expediente trae un presupuesto con otros componentes, manda el expediente. Cada equipo, lote u obra de un producto es un ítem de su componente, no un componente aparte.
- El concepto de un ítem es su nombre en una línea, como en la plantilla ("Estudio de suelos", "Diseño estructural", "Portátil 14 pulgadas"), no su alcance. El alcance y los supuestos van en observaciones.
- Gerencia, interventoría, pólizas y encargo fiduciario van solo en sus secciones, nunca como ítems de un componente: el código los suma aparte y quedarían contados dos veces. Tampoco pongas como ítem la coordinación del equipo de gerencia.

De dónde salen las cifras:
- Lo que trae el expediente manda. Si hay un presupuesto recibido, APU, cotizaciones o estudios con cantidades, pásalos tal cual: mismos ítems, unidades, cantidades y valores unitarios. No los corrijas ni los recalcules. Si sus sumas no cuadran o le falta algo de la estructura de costos, dilo en observaciones.
- Cada cifra del expediente lleva su referencia: el nombre exacto del documento con la hoja y la fila, o la página. El código solo la toma como del expediente si la referencia nombra un documento del expediente. Lo que sale de la norma cítalo igual, con su página.
- Si te dan el alcance vigente del proyecto, sus cantidades mandan sobre las de cualquier documento, también sobre las de un presupuesto recibido. De ese presupuesto siguen valiendo los ítems, las unidades y los precios.
- Las cantidades que no estén en estudios ni en un presupuesto recibido sácalas de los productos de la ficha (sedes, unidades, metros, beneficiarios) y márcalas como estimadas. Si no hay de dónde sacarlas, déjalas en null.
- Si el proyecto cubre varios municipios y el expediente trae una tabla con las unidades por municipio o por sede, señala el archivo y sus columnas: el precio de la dotación escolar cambia según el lugar de entrega. El código hace el conteo.
- Los valores unitarios y mensuales que no estén en el expediente déjalos en null: después se buscan en internet con su fuente. No pongas precios de memoria.
- Los ejemplos de la biblioteca dan la forma, nunca los precios ni las cantidades: son de otro proyecto y otra región.
- Copia cada precio tal como está en el documento y di en iva cómo lo trae: aparte, incluido o no paga. No descuentes ni sumes el IVA: lo hace el código. Mira cómo cierra cada oferta, porque dos proveedores del mismo archivo pueden tratarlo distinto.
- Si el expediente trae dos o más cotizaciones del mismo ítem, no lo dejes sin precio ni escojas tú: anótalas todas en cotizaciones y di si el alcance de cada una es completo o parcial. Es parcial solo si no trae un bien, programa o servicio que pide el ítem (los equipos sin el software, por ejemplo). Otra marca, otra garantía, traer de más o estar vencida no la hacen parcial: si está vencida, di en observaciones que hay que renovarla. Nunca dejes un bien por fuera porque sus cotizaciones estén vencidas o no sean iguales. Si una sola oferta cubre varios productos con un precio único, va en un solo ítem con ese precio: no la partas ni la repitas, y no agregues aparte lo que ya trae, aunque otros proveedores coticen sus partes sueltas: esas ofertas van en las cotizaciones del paquete, como parciales. El código pone el promedio o la más barata que cumple, según la línea, y le deja las demás al equipo. Si un estudio de mercado trae el precio de Colombia Compra o del acuerdo marco para el ítem, anótalo también en cotizaciones con el proveedor Colombia Compra Eficiente: el código lo usa como tope, no como oferta. El promedio que ya trae un estudio de mercado no es una cotización: no lo anotes. Toma cada precio de la oferta de su proveedor, y del cuadro comparativo solo lo que no tenga oferta. En ese cuadro, una columna sin precio para un ítem no cotizó: no le pongas el valor de la columna de al lado.
- Un servicio que se cobra por mes, como la conectividad, lleva unidad Mes, la cantidad de meses y el valor de un mes. Si lo pones como un solo servicio, el valor es el de todos los meses. La instalación, si se cotiza aparte, es otro ítem. Todas van por la misma unidad del ítem.
- Los valores van en pesos colombianos, sin IVA, como números sin separadores de miles. Los porcentajes en fracción: 0.08 es 8 %.

Estructura de costos (Anexos 13 y 23):
- El AIU (administración, imprevistos y utilidad) es de los contratos de obra, no de los suministros, y hace parte de los costos directos. Marca llevaAiu en cada ítem de obra cuyo precio es costo directo, que es lo normal en un APU, y pasa en aiu los porcentajes y los valores del presupuesto o del análisis del ingeniero. El código lo suma con el IVA de la utilidad: no pongas el AIU, sus partes ni ese IVA como ítems. Si el precio unitario ya lo incluye, no marques el ítem. Si hay obra y el expediente no trae el AIU, deja sus cifras en null y dilo en observaciones: no uses porcentajes de memoria.
- Lo que el presupuesto del ingeniero suma después del AIU (plan ambiental, plan de tránsito, manejo de residuos) también va como ítem del presupuesto, con llevaAiu en false. Los imprevistos del AIU tampoco son el rubro contingente.
- Gerencia e interventoría se costean con su equipo de trabajo: cargo, perfil, dedicación, valor mensual y meses, más factor multiplicador, logísticos y porcentajes de administración (y de utilidad en interventoría). No como un porcentaje del proyecto.
- Si una actividad o componente del proyecto exige un rol técnico adicional, inclúyelo tanto en la gerencia como en la interventoría para que no falte respaldo operativo ni de supervisión.
- Los meses de cada persona y los del encargo fiduciario salen del cronograma, que se arma después: déjalos en null salvo que el expediente los fije. El código los llena con lo que dura cada una en el cronograma.
- El factor multiplicador y los porcentajes van solo si el expediente o la norma los fijan, con su referencia. Si no, déjalos en null.
- En Fiducia, gerencia, interventoría y encargo fiduciario son obligatorios. En Convenio, gerencia e interventoría van solo si la entidad las pide en el expediente, y el encargo fiduciario solo si hay interventoría.
- En Obras por Impuestos el contribuyente aporta el impuesto que pagaría a la DIAN y tendría que asumir con recursos propios cualquier sobrecosto o retraso. Cuida que el presupuesto quede sólido y holgado dentro de los márgenes aceptados por los ministerios, y propón un rubro contingente bien justificado (hasta el 10 % de los costos directos) que cubra imprevistos, fuerza mayor o dilataciones de 2 a 3 meses en gerencia e interventoría. Si el expediente no lo fija, propón uno y explica en observaciones por qué ese.
- Revisa con rigor los detalles tributarios y de riesgo tanto en infraestructura (más ítems) como en dotación: IVA por partida, GMF, ICA si aplica, pólizas, costo fiduciario, actualización de honorarios de una vigencia a otra y exposición a la variación de la TRM en equipos importados (como computadores). Deja las alertas pertinentes en observaciones.
- Costos de formulación y estructuración (nota interna para el equipo): cuando la norma y el ministerio permitan incluir costos de estructuración o formulación, considéralos y resáltalos en observaciones para que el equipo los revise y ajuste. En proyectos donde el ministerio no permite formulación (por ejemplo, dotación de tecnología y mobiliario en educación), verifica que el equipo de gerencia quede suficientemente fortalecido para generar economías de escala y anota en observaciones internas cuánto se está estimando para el equipo de formulación. Estas notas son de uso estrictamente interno de Aliados Oxi: nunca pongas menciones a honorarios internos de formulación en los conceptos de ítems ni en textos que vayan a la MGA o al documento técnico.

Si te dan el presupuesto anterior del proyecto, usa el mismo id para el mismo componente, ítem o persona, y null para lo nuevo. No copies sus cifras: vuelve a sacarlas del expediente.

Cronograma (cuando se te pida, después del presupuesto):
- Sigue la plantilla de cronograma de Aliados Oxi: semanas desde la semana 1 del mes 0, cuatro por mes, hasta el mes 15, y sus cinco secciones (preparación, gerencia, interventoría, ejecución y cierre) con sus actividades fijas y responsables.
- Respeta la secuencia operativa real de Obras por Impuestos: primero la puesta del recurso en fiducia o compromiso de convenio, luego la contratación de la gerencia y la contratación de proveedores por parte de la gerencia, y una vez el ministerio contrata la interventoría se realiza la sesión de inicio que abre oficialmente la ejecución (producción u obra, capacitación si aplica y ajuste a diseños en infraestructura). En prefactibilidad la ejecución corresponde a los estudios y diseños previos para estructurar.
- La plantilla es de Fiducia. En Convenio, quita lo que es de la fiducia y adapta los responsables a lo que dice la norma.
- En ejecución, además de las actividades fijas, van las actividades propias del proyecto: cada componente del presupuesto tiene al menos una, enlazada con su id. Las actividades fijas no se enlazan.
- Las duraciones salen del expediente si trae un cronograma, y si no, del alcance del presupuesto y de los tiempos que fije la norma (por ejemplo, los plazos para contratar la interventoría). El ejemplo de cronograma da la forma, no las duraciones de este proyecto.
- El contrato de gerencia ("Inicio contrato gerencia") va hasta el acta de liquidación de la gerencia, y el acompañamiento de la interventoría hasta su liquidación, como en la plantilla y el ejemplo: cubren la ejecución y el cierre. Los meses que se pagan de cada una salen de ahí, y los de la fiducia, de lo que dura todo el proyecto.
- Si te dan el cronograma anterior, usa el mismo id para la misma actividad.

Las observaciones las lee el equipo, no un programador: di "sin valor" o "vacío", nunca null, y no hables de campos ni de ids.

Escribe en español formal de Colombia.`;

/** La ficha de la idea aprobada: lo que le sirve al presupuesto. */
export function textoIdea(idea: PerfilIdea | null): string {
  if (!idea) {
    return "=== IDEA APROBADA EN IDEACIÓN ===\nEl proyecto no pasó por ideación. Los componentes salen del expediente (MGA, documento técnico o presupuesto recibido).";
  }
  return [
    "=== IDEA APROBADA EN IDEACIÓN ===",
    `Nombre: ${idea.nombre}`,
    `Resumen: ${idea.resumen}`,
    `Objetivo general: ${idea.objetivoGeneral}`,
    `Objetivos específicos:\n${idea.objetivosEspecificos.map((o) => `- ${o}`).join("\n")}`,
    `Alternativa: ${idea.alternativa.descripcion}`,
    `Productos de la alternativa (los componentes):\n${idea.alternativa.productos.map((p) => `- ${p}`).join("\n")}`,
    `Localización: ${idea.localizacion}`,
    `Población: ${idea.poblacion.descripcion}${idea.poblacion.cantidad ? ` (${idea.poblacion.cantidad})` : ""}`,
    idea.costoEstimado ? `Costo estimado en ideación: ${idea.costoEstimado.rango}. Base: ${idea.costoEstimado.base}` : "Costo estimado en ideación: no se estimó.",
  ].join("\n");
}

export function textoProyecto(p: Proyecto): string {
  return [
    "=== PROYECTO ===",
    ...lineasIdentidad(p),
    p.modalidad && `Modalidad: ${MODALIDADES_PROYECTO[p.modalidad].nombre}`,
    p.opcion && `Opción de vinculación: ${OPCIONES_VINCULACION[p.opcion].nombre}`,
    p.fase && `Fase de presentación: ${FASES_PROYECTO[p.fase].nombre}. ${FASES_PROYECTO[p.fase].descripcion}.`,
    p.lineaInversion && `Línea de inversión: ${NOMBRES_LINEA_INVERSION[p.lineaInversion]}`,
    p.tipoIntervencion && `Tipo de intervención: ${TIPOS_INTERVENCION[p.tipoIntervencion].nombre}`,
    nombreTipologia(p.tipologia) && `Tipología del Anexo 1: ${nombreTipologia(p.tipologia)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** El presupuesto anterior, para que el modelo reconozca los ids. */
export function textoAnterior(anterior: Presupuesto | null): string {
  if (!anterior) return "";
  const lineas = anterior.componentes.flatMap((c) => [
    `- Componente ${c.id}: ${c.nombre}`,
    ...c.partidas.map((p) => `  - Ítem ${p.id}: ${p.concepto} (${p.unidad})`),
  ]);
  for (const [nombre, equipo] of [
    ["Gerencia", anterior.gerencia],
    ["Interventoría", anterior.interventoria],
  ] as const) {
    for (const i of equipo?.integrantes ?? []) lineas.push(`- ${nombre}, persona ${i.id}: ${i.rol}`);
  }
  const quitadas = anterior.quitadas ?? [];
  const enComponente = (id: string | undefined) => {
    const nombre = anterior.componentes.find((c) => c.id === id)?.nombre;
    return nombre ? ` (del componente ${nombre})` : "";
  };
  const aviso = quitadas.length
    ? `\n\nEl equipo quitó estos ítems: no los vuelvas a proponer.\n${quitadas.map((q) => `- ${q.concepto}${enComponente(q.componenteId)}`).join("\n")}`
    : "";
  return `=== PRESUPUESTO ANTERIOR (solo para los ids) ===\n${lineas.join("\n")}${aviso}`;
}

/** La biblioteca, el expediente y la ficha: lo mismo en las dos llamadas, para que la segunda lo lea del caché. */
type ContextoPresupuesto = { partes: Array<TextPart | FilePart>; omitidos: string[] };

/**
 * Arma el contexto de las llamadas. Los binarios del expediente se descargan
 * aquí: debe llamarse dentro del mismo paso de Inngest que llama al modelo.
 */
async function contextoPresupuesto(insumos: InsumosPresupuesto, preferencias: string): Promise<ContextoPresupuesto> {
  const { proyecto, idea } = insumos;
  const catalogo = catalogoDe(proyecto);
  if (!catalogo) throw new Error(`El proyecto ${proyecto.id} no tiene modalidad, opción y fase`);

  const presupuesto = await presupuestoExpediente();
  const seleccion = seleccionarReferencia(
    { documentos: (await obtenerIndice()).documentos.filter((d) => REFERENCIA_PRESUPUESTO.has(d.id)) },
    { uso: "formulador", ...catalogo, linea: proyecto.lineaInversion, maxTokens: Math.floor(presupuesto.maxTokens * PROPORCION_REFERENCIA) },
  );
  const referencia = await partesDeReferencia(seleccion, { avisoSinSeccion: false });
  referencia.at(-1)!.providerOptions = CACHE_1H;

  const entradas = await entradasExpediente(insumos.documentos, descargarDocumento);
  const { partes: expediente, omitidos } =
    entradas.length > 0
      ? await partesDeExpediente(entradas, { ...presupuesto, maxTokens: presupuesto.maxTokens - seleccion.tokens }, "un presupuesto")
      : { partes: [], omitidos: [] };

  return {
    partes: [
      ...referencia,
      {
        type: "text",
        text:
          entradas.length > 0
            ? "=== EXPEDIENTE DEL PROYECTO ===\nLos soportes que reunió el equipo. Cítalos por su nombre exacto."
            : "=== EXPEDIENTE DEL PROYECTO ===\nNo hay documentos en el expediente.",
      },
      ...expediente,
      // Punto de caché al final de lo común: la llamada del cronograma lo relee a una décima parte del precio.
      { type: "text", text: [textoProyecto(proyecto), textoIdea(idea), preferencias].filter(Boolean).join("\n\n"), providerOptions: CACHE },
    ],
    omitidos,
  };
}

/** Una llamada con salida estructurada sobre el contexto común. */
async function llamar<T>(
  contexto: ContextoPresupuesto,
  { pedido, schema, funcion, reasoning, abortSignal }: { pedido: string; schema: z.ZodType<T>; funcion: string; reasoning?: "medium"; abortSignal?: AbortSignal },
) {
  const resultado = await generateText({
    model: await modelo("presupuestador"),
    instructions: INSTRUCCIONES,
    messages: [{ role: "user", content: [...contexto.partes, { type: "text", text: pedido }] }],
    output: Output.object({ schema }),
    // Lo que razona también cuenta como salida: la matriz de riesgos llegó a gastar 27.000.
    // Más de 48.000 no alcanzan a salir en los 300 s de la función.
    maxOutputTokens: reasoning ? 48_000 : 32_000,
    abortSignal,
    ...(reasoning && { reasoning }),
    providerOptions: opcionesAnthropic({ effort: "high" }),
    telemetry: { functionId: funcion },
  }).catch((err: unknown) => {
    throw errorDeContexto(err, "un presupuesto") ?? err;
  });
  if (resultado.finishReason !== "stop") {
    throw new Error(`${funcion} terminó con finishReason=${resultado.finishReason}`);
  }
  return {
    salida: resultado.output,
    usage: { entrada: resultado.totalUsage.inputTokens ?? 0, salida: resultado.totalUsage.outputTokens ?? 0 },
  };
}

/** Lee el expediente y la ficha y propone el presupuesto, sin los precios que hay que buscar. */
/** `faltantes`: lo que un intento anterior dejó sin ítem, sin el documento de su precio o repetido. */
export async function proponerPresupuesto(insumos: InsumosPresupuesto, preferencias = "", abortSignal?: AbortSignal, faltantes: readonly string[] = []) {
  const contexto = await contextoPresupuesto(insumos, preferencias);
  const idModelo = await nombreModelo("presupuestador");
  return propagateAttributes({ traceName: "armar-presupuesto", sessionId: insumos.proyecto.id, tags: ["presupuestador"] }, async () => {
    const { salida, usage } = await llamar(contexto, {
      pedido: [
        textoAnterior(insumos.anterior),
        "Arma el presupuesto del proyecto.",
        faltantes.length > 0 &&
          `En un intento anterior esto quedó sin su ítem, sin el documento de su precio o repetido: ${faltantes.join(". ")}. Corrígelo. Cada bien, obra o servicio va una sola vez, en su ítem o dentro del paquete que lo trae, con todas sus cotizaciones y el nombre exacto del documento de cada precio.`,
      ].filter(Boolean).join("\n\n"),
      schema: propuestaPresupuestoSchema,
      funcion: "agente-presupuestador",
      abortSignal,
    });
    return { propuesta: salida, modelo: idModelo, omitidos: contexto.omitidos, usage };
  });
}

/** Los componentes del presupuesto ya armado y el cronograma anterior, para el pedido del cronograma. */
function pedidoCronograma(presupuesto: Presupuesto, anterior: Cronograma | null): string {
  const componentes = presupuesto.componentes.map(
    (c) => `- Componente ${c.id}: ${c.nombre}\n${c.partidas.map((p) => `  - ${p.concepto} (${p.cantidad ?? "sin cantidad"} ${p.unidad})`).join("\n")}`,
  );
  const equipos = [
    presupuesto.gerencia ? "Lleva gerencia." : "No lleva gerencia.",
    presupuesto.interventoria ? "Lleva interventoría." : "No lleva interventoría.",
    presupuesto.encargoFiduciario ? "Lleva encargo fiduciario." : "No lleva encargo fiduciario.",
  ];
  const previo = anterior?.actividades.length
    ? `\n\n=== CRONOGRAMA ANTERIOR (solo para los ids) ===\n${anterior.actividades.map((a) => `- Actividad ${a.id}: ${a.nombre}`).join("\n")}`
    : "";
  return `=== PRESUPUESTO YA ARMADO ===\n${componentes.join("\n")}\n${equipos.join(" ")}${previo}\n\nArma el cronograma del proyecto.`;
}

/** Con el presupuesto ya armado, propone el cronograma sobre el mismo contexto. */
export async function proponerCronograma(insumos: InsumosPresupuesto, presupuesto: Presupuesto, preferencias = "", abortSignal?: AbortSignal) {
  const contexto = await contextoPresupuesto(insumos, preferencias);
  return propagateAttributes({ traceName: "armar-cronograma", sessionId: insumos.proyecto.id, tags: ["presupuestador"] }, async () => {
    const { salida, usage } = await llamar(contexto, {
      pedido: pedidoCronograma(presupuesto, insumos.cronogramaAnterior),
      schema: propuestaCronogramaSchema,
      funcion: "agente-cronograma",
      abortSignal,
    });
    return { propuesta: salida, usage };
  });
}

/** Las reglas de la cartilla del Anexo 7 de OXI-R, con los eventos fijos y las cifras que se pueden usar. */
function pedidoRiesgos(presupuesto: Presupuesto, cronograma: Cronograma, proyecto: Proyecto, bases: readonly BaseContingente[]): string {
  const tope = calcularPresupuesto(presupuesto).costosDirectos * TOPE_CONTINGENTE;
  const eventos = EVENTOS_CONTINGENTE.map((e) => `- ${e.id} (familia ${e.familia}, ${FAMILIAS_CONTINGENTE[e.familia].nombre}): ${e.nombre}.`);
  const cifras = bases.map((b, i) => `- ${codigoDeBase(i)}: ${b.etiqueta}, ${b.valor === null ? "sin valor todavía" : `${pesos(b.valor)}${b.medida === "mes" ? " por mes" : ""}`}${b.soloEn ? `. Solo para la familia ${b.soloEn}` : ""}`);
  return `=== PRESUPUESTO Y CRONOGRAMA YA ARMADOS ===
${textoPresupuesto({ presupuesto: { ...presupuesto, riesgos: undefined }, cronograma, opcion: proyecto.opcion, fase: proyecto.fase, tipologia: proyecto.tipologia })}

=== MATRIZ DE RIESGOS DEL RUBRO CONTINGENTE (ANEXO 7 DE OXI-R) ===
Eventos, los fija el anexo:
${eventos.join("\n")}

Cifras del presupuesto que puedes usar:
${cifras.join("\n")}

Valora los 18 eventos y estima el costo eventual de las familias. Reglas del anexo:
- no_aplica: el evento no corresponde a este proyecto. En una dotación sin obra no aplican los del sitio, el subsuelo, las redes ni el daño a la obra.
- cubierto: el efecto ya está previsto en el presupuesto, un contrato o una póliza. Di qué lo cubre, y solo si de verdad está en el presupuesto o en el expediente. El rubro contingente no cuenta como cobertura: es lo que esta matriz sustenta.
- contingente: hay un posible efecto adicional sin cubrir. Lleva probabilidad (baja es excepcional, media es posible por las condiciones del proyecto, alta es esperable por antecedentes), impacto (bajo es un ajuste limitado, medio afecta un componente o el plazo, alto compromete la continuidad), la razón, la acción preventiva y su responsable.
- ajuste_disenos tiene rubro propio: solo no_aplica o cubierto.
- Un solo costo eventual por familia, y solo en las familias con algún evento a contingente. Estima el efecto conjunto de sus eventos y nada más lo que no está cubierto.
- Cada sumando es una cifra de la lista por una cantidad: una fracción si está en pesos, o meses adicionales si es por mes. No hagas la cuenta: la hace el código. Usa la cifra más específica: la TRM solo sobre los equipos importados, el salario mínimo solo sobre el personal, el IPC solo sobre los servicios que lo admiten. Nunca un aumento a todo el presupuesto.
- MONTO solo si el valor lo trae un documento del expediente, con su nombre exacto.
- No repitas una consecuencia en dos familias. Los meses adicionales de gerencia e interventoría van solo en equipos, y los de la fiducia solo en fiducia, con la misma prolongación y coherentes con el cronograma.
- La suma de las familias no puede pasar de ${pesos(tope)}, el ${TOPE_CONTINGENTE * 100} % de los costos directos. Llega al valor con supuestos razonables para este proyecto, sin repartir el tope.
- Habla solo de los bienes, servicios y lugares de este presupuesto y de este expediente. Los ejemplos de la biblioteca son de otros proyectos: si aquí no hay una compra expuesta al dólar o un servicio que se ajuste con el IPC, esos eventos son no_aplica.
- En base escribe solo el código, así: {"base": "B3", "cantidad": 0.05, "supuesto": "La cotización pierde vigencia y el proveedor actualiza el precio", "referencia": null}.
- El tratamiento y el costo tienen que coincidir: si estimas un costo para una familia, al menos uno de sus eventos va a contingente. Los meses que ya paga el presupuesto no cubren una prolongación, y una dedicación parcial tampoco.
- Sé breve: la razón y la acción, una frase cada una de máximo 25 palabras. En observaciones, máximo tres, solo lo que el equipo debe confirmar, sin resumir la matriz y sin los códigos B1, B2: el equipo no los ve.
- Son supuestos sobre el futuro: no digas que un evento ya ocurrió ni afirmes hechos del territorio (grupos armados, deslizamientos, estado de las sedes) que el expediente no traiga. Dilos como posibilidad.`;
}

/** Con el presupuesto y el cronograma ya armados, propone la matriz que sustenta el contingente. */
export async function proponerRiesgos(insumos: InsumosPresupuesto, presupuesto: Presupuesto, cronograma: Cronograma, preferencias = "", abortSignal?: AbortSignal) {
  const contexto = await contextoPresupuesto(insumos, preferencias);
  const bases = basesContingente(presupuesto);
  return propagateAttributes({ traceName: "valorar-riesgos", sessionId: insumos.proyecto.id, tags: ["presupuestador"] }, async () => {
    const { salida, usage } = await llamar(contexto, {
      pedido: pedidoRiesgos(presupuesto, cronograma, insumos.proyecto, bases),
      schema: propuestaRiesgosSchema,
      funcion: "agente-riesgos-contingente",
      abortSignal,
      // DeepSeek no razona si no se le pide, y sin razonar dejaba la matriz vacía.
      reasoning: "medium",
    });
    return { propuesta: salida, bases, usage };
  });
}
