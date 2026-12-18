import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, isStepCount, Output, type ModelMessage, type ToolSet } from "ai";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { leerMemoria } from "@/features/conversaciones/data/leer-memoria";
import { perfilSinCitas } from "@/features/ideacion/domain/citas";
import { textoFicha } from "@/features/ideacion/server/ficha";
import { textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import { textoInventario } from "@/features/proyectos/domain/inventario";
import { herramientasBusquedaExpediente } from "@/features/proyectos/server/herramientas-expediente";
import { expedienteBuscable, herramientaLeerDocumento } from "@/features/proyectos/server/leer-documento-expediente";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { herramientasReferencia } from "@/features/referencia/server/herramientas-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { busquedaWeb, modelo, nombreModelo, opcionesAnthropic } from "@/lib/ai/models";
import type { FuenteAnexo } from "@/db/schema";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { quienFirma, type TipoCertificado } from "../domain/catalogo";
import { certificadoRedactadoSchema, type SalidaCertificado } from "../schemas";
import { certificadoSinCuerpo } from "../domain/redactado";
import { herramientasAnexo, type lectorDeLibros } from "./anexo-excel";

/** Pasos de lectura del expediente: cada búsqueda, tabla o lectura es uno. */
const MAX_PASOS = 28;

/** Búsquedas en internet por certificado: el plan de desarrollo o el acto del POT. Cada una se cobra aparte. */
const MAX_BUSQUEDAS = 3;

/** Veces que se retoma un turno que la API pausó a mitad de las búsquedas. */
const MAX_REANUDACIONES = 2;

const INSTRUCCIONES = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de Obras por Impuestos en Colombia bajo la MGA. Redactas un certificado que debe firmar la entidad territorial del proyecto (gobernación, alcaldía o su secretaría de planeación) para el expediente que se radica ante la Agencia de Renovación del Territorio (ART). Lo escribes con lo que hay en el expediente del proyecto, como lo haría un estructurador que conoce el proyecto, para que la entidad solo revise, complete lo resaltado y firme.

Cómo trabajas:
- Primero lees. El contexto trae el inventario del expediente, no su texto. Busca con buscarEnExpediente, abre con leerDocumentoExpediente y lee las tablas completas con leerTablasExpediente. Para cualquier conteo, suma o porcentaje sobre filas usa calcularTablasExpediente y da su resultado: no cuentes tú. Para otras cuentas usa calcular.
- Si el certificado lleva anexo, mira las hojas reales con verHojasExcel y defínelo con definirAnexo usando los encabezados exactos que devuelve. Si devuelve error, corrige y vuelve a llamarla hasta que funcione. Si otro libro completa cada fila (coordenadas, matrícula), agrégalo como complemento con una columna clave que identifique la fila en los dos (un código, no un nombre). Con el anexo definido, saca TODA cifra por municipio o por estado con contarEnAnexo, no contando a mano ni dejando la tabla entre corchetes.
- Lo que exige la norma está en la biblioteca: buscarEnReferencia y leerReferencia (el Anexo 6 de factibilidad OXI-R, el Manual Operativo y el Decreto Legislativo 1389 de 2026).
- El nombre del proyecto es el oficial de la MGA si el expediente o las indicaciones del equipo lo traen, con su código ID MGA. Las indicaciones del equipo mandan sobre la ficha.
- No inventes cifras, nombres de funcionarios, números de decretos, fechas, acuerdos ni planes. Lo que no tiene fuente va entre corchetes con lo que hay que poner, p. ej. "[número del decreto]" o "[Ordenanza No. ___ de 2024]", y se anota en pendientes. Lo que solo sabe la entidad (fecha de expedición, quién firma si el expediente no lo dice) también va entre corchetes.
- Si el expediente muestra un problema que puede tumbar el certificado (soportes que no cuadran, activos con daño severo, cifras sin conciliar, una entidad evaluadora que no corresponde), dilo en la nota para la entidad con la cifra y el documento.
- Escribe como un documento oficial colombiano: español formal, frases completas, cifras con punto de miles. Sin rayas ni punto y coma.

Cuando termines de leer se te pedirá el certificado en una estructura fija.`;

const PEDIDO_CERTIFICADO =
  "Terminaste de leer. Entrega el certificado completo con lo que encontraste. Usa solo lo que leíste en esta conversación, en el contexto o en las indicaciones: lo demás va entre corchetes y en pendientes. Las cifras son las que devolvieron contarEnAnexo, calcularTablasExpediente o calcular. Cada numeral lleva su texto completo: un certificado sin cuerpo no sirve. En fuentes van los nombres exactos de los documentos del expediente que usaste. El anexo es el que quedó definido con definirAnexo: remite a él en el certificado.";

function hoy() {
  return new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" }).format(new Date());
}

/** El contexto del certificado: el proyecto, lo que el equipo pidió, el inventario y lo que pide la norma. */
async function contexto(insumos: InsumosCertificados, tipo: TipoCertificado, otros: readonly TipoCertificado[]) {
  const { proyecto, documentos, idea, presupuesto, indicaciones } = insumos;
  const [memoria, indice] = await Promise.all([leerMemoria(proyecto.id), obtenerIndice()]);
  const bloques = [
    textoFicha(proyecto),
    idea ? `=== IDEA APROBADA ===\n${JSON.stringify(perfilSinCitas(idea), null, 2)}` : "No hay una idea aprobada: trabaja con la ficha y el expediente.",
    presupuesto?.presupuesto
      ? `=== PRESUPUESTO ARMADO ===\n${textoPresupuesto({ presupuesto: presupuesto.presupuesto, cronograma: presupuesto.cronograma, opcion: proyecto.opcion, fase: proyecto.fase })}`
      : "El proyecto todavía no tiene presupuesto armado en la app.",
    memoria.instrucciones ? `=== INSTRUCCIONES DEL EQUIPO PARA EL PROYECTO ===\n${memoria.instrucciones}` : "",
    indicaciones ? `=== INDICACIONES DEL EQUIPO PARA ESTOS CERTIFICADOS ===\n${indicaciones}` : "",
    `=== EXPEDIENTE (inventario) ===\n${textoInventario(documentos)}`,
    `=== BIBLIOTECA (índice) ===\n${indiceParaPrompt(indice, { uso: "chat", modalidad: proyecto.modalidad, catalogo: catalogoDe(proyecto), linea: proyecto.lineaInversion })}`,
    [
      `=== EL CERTIFICADO QUE REDACTAS: ${tipo.nombre} ===`,
      `Lo firma: ${quienFirma(tipo, proyecto)}`,
      `Lo que exige la norma: ${tipo.requisito}`,
      `Cómo se redacta:\n${tipo.guia}`,
      otros.length ? `Los otros certificados que se piden a la entidad, para no repetir lo que va en ellos: ${otros.map((o) => o.nombre).join(", ")}.` : "",
      `Fecha de hoy: ${hoy()}. La fecha de expedición la pone la entidad.`,
    ]
      .filter(Boolean)
      .join("\n"),
  ];
  return bloques.filter(Boolean).join("\n\n");
}

export type CertificadoDeHugo = SalidaCertificado & {
  /** El anexo que Hugo definió y el código pudo armar. Null si no lleva o no lo logró. */
  anexo: FuenteAnexo | null;
  modelo: string;
  usage: { entrada: number; salida: number };
};

/**
 * Redacta un certificado con el expediente: primero lee con las herramientas
 * del expediente y la biblioteca, y después entrega el certificado en una
 * llamada aparte con salida estructurada, como el investigador.
 */
export async function redactarCertificadoConHugo({
  insumos,
  tipo,
  otros,
  leerLibro,
}: {
  insumos: InsumosCertificados;
  tipo: TipoCertificado;
  otros: readonly TipoCertificado[];
  leerLibro: ReturnType<typeof lectorDeLibros>;
}): Promise<CertificadoDeHugo> {
  const { proyecto, documentos } = insumos;
  const web = busquedaWeb({ maxUses: MAX_BUSQUEDAS });
  const anexo = tipo.anexo ? herramientasAnexo(leerLibro) : null;
  const herramientas: ToolSet = {
    ...herramientasBusquedaExpediente(expedienteBuscable(documentos)),
    leerDocumentoExpediente: herramientaLeerDocumento(documentos),
    ...herramientasReferencia({ modalidad: proyecto.modalidad }),
    calcular: herramientaCalcular,
    ...(anexo?.herramientas ?? {}),
    ...(web?.herramientas ?? {}),
  };

  return propagateAttributes({ traceName: "redactar-certificado", sessionId: proyecto.id, tags: ["certificados", tipo.id] }, async () => {
    const usage = { entrada: 0, salida: 0 };
    const sumar = (u: { inputTokens?: number; outputTokens?: number }) => {
      usage.entrada += u.inputTokens ?? 0;
      usage.salida += u.outputTokens ?? 0;
    };
    const mensajes: ModelMessage[] = [
      { role: "user", content: `${await contexto(insumos, tipo, otros)}\n\nLee en el expediente lo que necesitas para redactar este certificado.` },
    ];

    // 1. Lectura. El texto de estos pasos se descarta: queda lo que leyó en la conversación.
    for (let intento = 0; intento <= MAX_REANUDACIONES; intento++) {
      const lectura = await generateText({
        model: await modelo("formulador"),
        instructions: INSTRUCCIONES,
        messages: mensajes,
        tools: herramientas,
        stopWhen: isStepCount(MAX_PASOS),
        maxOutputTokens: 12_000,
        providerOptions: opcionesAnthropic({ effort: "medium" }),
        telemetry: { functionId: "redactar-certificado-lectura" },
      });
      sumar(lectura.totalUsage);
      mensajes.push(...lectura.response.messages);
      if (lectura.rawFinishReason !== "pause_turn") break;
    }

    // 2. Certificado. Las herramientas siguen declaradas porque la conversación trae sus llamadas.
    const salida = await generateText({
      model: await modelo("formulador"),
      instructions: INSTRUCCIONES,
      messages: [...mensajes, { role: "user", content: PEDIDO_CERTIFICADO }],
      tools: herramientas,
      toolChoice: "none",
      output: Output.object({ schema: certificadoRedactadoSchema }),
      maxOutputTokens: 20_000,
      providerOptions: opcionesAnthropic({ effort: "low" }),
      telemetry: { functionId: "redactar-certificado" },
    });
    sumar(salida.totalUsage);
    if (salida.finishReason !== "stop") throw new Error(`El certificado terminó con finishReason=${salida.finishReason}`);
    if (certificadoSinCuerpo(salida.output.certificado)) throw new Error("Hugo entregó el certificado sin contenido en los numerales.");

    const nombres = new Set(documentos.map((d) => d.nombre));
    return {
      ...salida.output,
      fuentes: [...new Set(salida.output.fuentes.filter((f) => nombres.has(f)))],
      anexo: anexo?.definido() ?? null,
      modelo: await nombreModelo("formulador"),
      usage,
    };
  });
}
