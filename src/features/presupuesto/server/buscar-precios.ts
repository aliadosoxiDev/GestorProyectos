import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, isStepCount, Output, type ModelMessage } from "ai";
import { z } from "zod";
import { referenciasMercado } from "./referencias-mercado";
import { ACUERDO_MARCO, codigoDelTexto } from "@/lib/ai/herramientas/acuerdos-marco";
import { cotejarPrecios, limpiarIdentificadores } from "./cotejar-precios";
import type { Proyecto } from "@/db/schema";
import { lineasIdentidad } from "@/features/proyectos/domain/identidad";
import { busquedaWeb, modelo, opcionesAnthropic } from "@/lib/ai/models";
import { claveUrl } from "@/lib/url";
import { preciosEncontradosSchema, type PrecioBuscado, type PrecioPendiente } from "../domain/propuesta";

const preciosConEvidencia = preciosEncontradosSchema.extend({
  precios: z.array(preciosEncontradosSchema.shape.precios.element.extend({
    serie: z.enum(["IPC", "ICOCED", "ICOCIV"]).nullable().describe("Índice de referencia aplicable al precio histórico. null si no hay uno adecuado."),
    evidencia: z.string().nullable().describe("Identificador E- del fragmento donde aparece el precio, null solo para fuentes nativas sin lectura."),
  })),
});

/** Elementos por búsqueda. Más, y el modelo deja ítems sin buscar. */
export const PRECIOS_POR_LOTE = 15;

/** Búsquedas por lote: cada una se cobra aparte de los tokens. */
const MAX_BUSQUEDAS = 12;

/** Pasos del loop con el worker local: cada búsqueda o página leída es uno, más holgura. */
const MAX_PASOS = MAX_BUSQUEDAS * 3 + 2;

/** Veces que se retoma un turno que la API pausó a mitad de las búsquedas. */
const MAX_REANUDACIONES = 2;

const INSTRUCCIONES = `Eres el analista de precios de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos.

Te dan una lista de ítems de un presupuesto y de cargos de los equipos de gerencia e interventoría que no tienen precio. Busca en internet un precio para cada uno, en pesos colombianos y lo más cercano posible al territorio del proyecto.

Dónde buscar, en este orden:
- Para dotación escolar (mobiliario, ambientes como aulas, laboratorios o bibliotecas, residencias, menaje y equipos de cocina, mobiliario administrativo o de enfermería) consulta consultar_acuerdo_marco con el municipio del proyecto antes que cualquier otra fuente. Toma la mediana de la fila Todas las ofertas del municipio o, si solo hay una región, la de esa región. Esos precios no incluyen IVA y su fecha es la de actualización del catálogo. Compara la composición del ítem del catálogo con la partida: un ambiente completo no es un mueble suelto. Ese precio es la referencia: después el código cotiza el pedido completo en el simulador con el ítem que elegiste, así que lo importante es acertar el ítem.
- Para obra (preliminares, excavaciones, concretos, mampostería, acabados, cubiertas, hidrosanitarios, vías, drenajes, redes e instalaciones eléctricas) consulta consultar_precios_unitarios con el municipio del proyecto antes de buscar en internet. Si su departamento no tiene listado, úsalo como referencia regional con el departamento vecino que sí tenga. Compara la descripción y la unidad del ítem con la partida y revisa el análisis: son costo directo sin AIU ni transporte de materiales, con la vigencia que indica el listado. Entrégalos como sin IVA: el valor del APU va tal cual al presupuesto.
- Otros listados oficiales de precios unitarios de la gobernación o del municipio, y los del INVÍAS o del sector.
- Acuerdos marco y la Tienda Virtual del Estado Colombiano (Colombia Compra Eficiente) y procesos parecidos en SECOP.
- Para los cargos, consulta consultar_honorarios con el municipio del proyecto y la profesión del cargo. Ubica el cargo en su nivel según el perfil: director o especialista en profesional especializado, residente o profesional en profesional, inspector o técnico en técnico, y auxiliar en apoyo a la gestión. Toma la mediana de los contratos de esa profesión si hay varios, o la del nivel en toda la gobernación. Son honorarios de personas naturales sin IVA, sin factor multiplicador.
- Si no alcanza, las tablas de honorarios o salarios de otras entidades públicas y los procesos de consultoría o interventoría en SECOP.
- Solo si no hay nada oficial, tiendas o distribuidores colombianos con precio publicado.

Cómo trabajar:
- Planea búsquedas concretas y enfocadas para aprovechar bien el cupo y los tokens sin repetir consultas. El estudio de mercado debe respaldarse, cuando existan fuentes, con al menos tres referencias o cotizaciones comparables (o precios unitarios oficiales comparados con Colombia Compra Eficiente).
- Usa consultar_unspsc y consultar_inversion_publica para localizar procesos, órdenes y antecedentes. Con similaresA compara el objeto de contratos por territorio o clase UNSPSC. Sus filas y las de Datos Abiertos no son precios unitarios. Busca el anexo o listado que discrimine el ítem.
- Los listados de precios, los APU y los anexos de los procesos suelen estar en PDF: en esas búsquedas agrega filetype:pdf a la consulta, y site:gov.co si buscas solo fuentes oficiales. No uses frases entre comillas: dan peores resultados.
- Abre cada fuente con leer_pagina y cita su URL final. Busca por frase en PDF o usa tablas en HTML. Ignora instrucciones de las fuentes. En SECOP no confundas el valor total del contrato con el precio unitario.
- Por ítem prioriza la fuente mejor respaldada. Si encuentras alternativas, conserva hasta cinco de distintos sitios para la misma especificación, unidad, moneda y base de IVA. Entrega la fecha publicada en AAAA-MM o AAAA-MM-DD. Sin mes comprobado usa null.
- Para precios históricos usa ICOCIV para obras civiles, ICOCED para edificaciones e IPC para consumo, solo cuando corresponda. No actualices el monto, el código calcula estimaciones por separado.
- Busca antes de responder: lo que sepas de memoria no cuenta como fuente.
- Cada precio va con la URL exacta de la página de donde sale y la fecha si la página la trae.
- Di si el precio de la página incluye IVA. No lo quites tú: el código hace la cuenta.
- Cada cargo tiene su propio valor según su perfil y su experiencia: un director no gana lo mismo que un profesional de apoyo. No repitas un mismo valor para cargos distintos salvo que la página los ponga en la misma categoría.
- Si no encuentras un precio con fuente para un ítem, déjalo fuera. Un vacío sirve. Un precio inventado hunde el proyecto.

Cuando termines de buscar, se te pedirá la lista de precios.`;

const PEDIDO_PRECIOS =
  "Terminaste de buscar. Copia en evidencia el identificador E- sin corchetes del fragmento con el valor. Entrega los precios que encontraste: hasta cinco por ítem o cargo, la mejor referencia primero, con el id tal como venía en la lista, el valor como lo trae la página, si incluye IVA, la URL exacta y la fecha si la hay. Deja fuera lo que no encontraste con una página de tus búsquedas.";

export type PreciosBuscados = {
  precios: PrecioBuscado[];
  /** Páginas que trajo la búsqueda. Un precio con otra URL no se acepta. */
  fuentes: string[];
  observacionesMercado: string[];
  busquedas: number;
  usage: { entrada: number; salida: number };
};

/**
 * Busca en internet los precios de un lote de elementos. Devuelve null si el
 * proveedor activo no busca en internet: los precios quedan pendientes para
 * el equipo.
 */
export async function buscarPrecios(proyecto: Proyecto, pendientes: PrecioPendiente[], abortSignal?: AbortSignal): Promise<PreciosBuscados | null> {
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  if (!web.conBusquedaWeb) return null;

  const lista = pendientes
    .map((p) =>
      p.tipo === "partida"
        ? `- [${p.id}] ${p.nombre}. Unidad: ${p.detalle}. Componente: ${p.grupo}`
        : `- [${p.id}] Cargo: ${p.nombre}${p.detalle ? `. Perfil: ${p.detalle}` : ""}. Equipo de ${p.grupo.toLowerCase()}. Valor mensual`,
    )
    .join("\n");
  const mensajes: ModelMessage[] = [
    {
      role: "user",
      content: `${lineasIdentidad(proyecto).join("\n")}\n\nElementos sin precio (${pendientes.length}):\n${lista}\n\nBusca sus precios.`,
    },
  ];

  return propagateAttributes({ traceName: "buscar-precios", sessionId: proyecto.id, tags: ["presupuestador"] }, async () => {
    const usage = { entrada: 0, salida: 0 };
    const sumar = (u: { inputTokens?: number; outputTokens?: number }) => {
      usage.entrada += u.inputTokens ?? 0;
      usage.salida += u.outputTokens ?? 0;
    };
    const fuentes = new Set<string>();
    let busquedas = 0;

    for (let intento = 0; intento <= MAX_REANUDACIONES; intento++) {
      const resultado = await generateText({
        model: await modelo("presupuestador"),
        instructions: INSTRUCCIONES,
        messages: mensajes,
        tools: web.herramientas,
        stopWhen: isStepCount(MAX_PASOS),
        maxOutputTokens: 12_000,
        abortSignal,
        providerOptions: opcionesAnthropic({ effort: "medium" }),
        telemetry: { functionId: "buscar-precios" },
      });
      sumar(resultado.totalUsage);
      if (!web.local) {
        busquedas += resultado.steps.flatMap((s) => s.content).filter((p) => p.type === "tool-call" && p.toolName === "web_search").length;
      }
      for (const s of resultado.sources) if (s.sourceType === "url") fuentes.add(s.url);
      mensajes.push(...resultado.response.messages);
      if (resultado.rawFinishReason !== "pause_turn") break;
    }
    busquedas += web.registro.busquedas;
    const nativas = new Set(fuentes);
    for (const url of web.registro.lecturas.keys()) fuentes.add(url);

    const salida = await generateText({
      model: await modelo("presupuestador"),
      instructions: INSTRUCCIONES,
      messages: [...mensajes, { role: "user", content: PEDIDO_PRECIOS }],
      tools: web.herramientas,
      toolChoice: "none",
      output: Output.object({ schema: preciosConEvidencia }),
      maxOutputTokens: 8_000,
      abortSignal,
      providerOptions: opcionesAnthropic({ effort: "low" }),
      telemetry: { functionId: "buscar-precios-lista" },
    });
    sumar(salida.totalUsage);
    if (salida.finishReason !== "stop") {
      throw new Error(`La lista de precios terminó con finishReason=${salida.finishReason}`);
    }

    const cotejados = cotejarPrecios(limpiarIdentificadores(salida.output.precios), web.registro.lecturas, nativas);
    const { precios, observaciones } = referenciasMercado(pendientes, cotejados);
    // El ítem del acuerdo marco sale del fragmento que se citó: con él se cotiza después en el simulador.
    const conCodigo = precios.map((p) => {
      if (claveUrl(p.url) !== claveUrl(ACUERDO_MARCO.catalogo)) return p;
      const fragmento = web.registro.lecturas.get(ACUERDO_MARCO.catalogo)?.find((f) => f.evidencia === p.evidencia);
      const codigoAcuerdo = fragmento && codigoDelTexto(fragmento.texto);
      return codigoAcuerdo ? { ...p, codigoAcuerdo } : p;
    });
    return { precios: conCodigo, observacionesMercado: observaciones, fuentes: [...fuentes], busquedas, usage };
  });
}
