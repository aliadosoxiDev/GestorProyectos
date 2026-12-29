import "server-only";
import { propagateAttributes } from "@langfuse/tracing";
import { generateText, isStepCount, Output, type ModelMessage, type ToolSet } from "ai";
import { herramientasBusquedaExpediente } from "@/features/expediente/server/herramientas-expediente";
import { expedienteBuscable, herramientaLeerDocumento } from "@/features/expediente/server/leer-documento-expediente";
import { herramientasReferencia } from "@/features/referencia/server/herramientas-referencia";
import { herramientaCalcular } from "@/lib/ai/herramientas/calculadora";
import { modelo, nombreModelo, opcionesAnthropic } from "@/lib/ai/models";
import type { FuenteAnexo } from "@/db/schema";
import type { InsumosCertificados } from "../data/obtener-insumos-certificados";
import { CERTIFICADOS_OXI_R, esDepartamental } from "../domain/catalogo";
import { fichaConAlcance } from "../domain/alcance-anexo";
import { camposFaltantes, completarFicha, construirFicha } from "../domain/ficha-maestra";
import { propuestosValidos, sinLista } from "../domain/propuestas";
import { fichaMaestraSchema, listaPlanSchema, planCertificadosSchema, type SalidaPlan } from "../schemas";
import { contextoProyecto, INSTRUCCIONES_HUGO } from "./agente-certificador";
import { type lectorDeLibros } from "@/features/expediente/server/lector-libros";
import { herramientasAnexo } from "./anexo-excel";

const MAX_PASOS = 24;

const MAX_REANUDACIONES = 2;

/** Pasos para definir el anexo cuando la lectura terminó sin él. */
const MAX_PASOS_ANEXO = 8;

/** El paso tiene 300 segundos y todavía falta entregar la propuesta: después de esto ya no se pide el anexo otra vez. */
const MAX_ANTES_DEL_ANEXO_MS = 150_000;

/** La lista de una veintena de documentos con su motivo y la ficha con fuentes no caben en 6.000. */
const MAX_SALIDA_PLAN = 16_000;

/** Lo que va en el anexo del proyecto: una sola relación que usan todos los documentos del paquete. */
const GUIA_ANEXO = `El anexo del proyecto es una sola relación en Excel de los activos o sedes beneficiarias que usan todos los documentos del paquete: el certificado de afectación, el de la secretaría del sector, los de los alcaldes y los de plan de vida. Defínelo con definirAnexo sobre el libro del expediente que tenga una fila por activo o sede (el seguimiento de la UNGRD, la base de sedes, la matriz del diagnóstico), con estas columnas si están: municipio, establecimiento o institución, su código DANE, el código DANE de la sede, sede, zona (urbana o rural), matrícula o población, coordenadas, estado del soporte de afectación, habitabilidad, nivel de daño, fecha de visita, entidad que evaluó, documento de soporte y lo pendiente. Usa los títulos exactos Municipio, Código DANE sede, Estado documental, Habitabilidad y Matrícula cuando existan esos datos. Distingue el código de la institución del de la sede. Si aparecen CODIGO_DANE y DANE_ANTERIOR comprueba cuál identifica de forma única cada sede. Conserva ambos y usa el de sede para el cruce. Prioriza un complemento con matrícula y georreferenciación juntas. Llama Soporte principal a la columna de evidencia principal. En otros sectores lleva las columnas equivalentes: el nombre de cada activo y el código que lo identifica (el de habilitación en salud, la matrícula inmobiliaria, el del sistema o el tramo), con la palabra Código en el título. Si las indicaciones del equipo, sus instrucciones para el proyecto o la idea aprobada dicen que el proyecto cubre solo una parte de los activos del libro (por ejemplo, las sedes habitables), usa filtro para que entren solo esos: las cifras de todos los documentos salen de ahí. No filtres por una propuesta que el equipo no ha decidido: en ese caso entran todas y pones como primer pendiente que confirme cuáles van. No copies una numeración previa, el sistema la añade. No incluyas el ID MGA en el título, el equipo lo confirma después. Si otro libro completa cada fila (coordenadas, matrícula, población étnica), agrégalo como complemento con una columna clave que identifique la fila en los dos (un código, no un nombre). Deja al final una columna vacía para que la entidad valide cada fila. Título: "Anexo A. Relación de ... y estado de afectación".`;

function pedidoPlan(insumos: InsumosCertificados) {
  const { proyecto } = insumos;
  const propuestos = CERTIFICADOS_OXI_R.filter((t) => t.propuesto);
  return [
    "=== TU TAREA: PREPARAR EL PAQUETE DE DOCUMENTOS ===",
    "Antes de redactar, define el anexo del proyecto y propone qué documentos del paquete van según lo que muestra el expediente.",
    GUIA_ANEXO,
    "Prepara la ficha maestra para todos los firmantes. Busca el nombre oficial, ID MGA, entidad, municipios, beneficiarios, activos afectados, presupuesto, decretos y soportes. Un registro por campo con fuente y ubicación verificables. Usa las indicaciones del equipo si corrigen la ficha. Distingue matrícula de sedes y totales de subtotales. Omite datos sin evidencia o en conflicto y explica las diferencias en el resumen.",
    "Van siempre, no los listes: certificado de afectación, de planeación, de precios y único.",
    "Estos dependen del expediente. Propón cada uno que aplique, con su ámbito y el motivo con la cifra o el documento:",
    ...propuestos.map((t) => `- ${t.id} (${t.nombre}): ${t.cuando}`),
    esDepartamental(proyecto)
      ? `La entidad territorial es el departamento: propón un certificado del alcalde por cada municipio con activos del proyecto, con el nombre como está en la ficha (${proyecto.municipios.join(", ") || "sin municipios en la ficha"}).`
      : "La entidad territorial es el municipio: no propongas certificados de alcalde, porque el alcalde ya firma como representante legal.",
    "Para el de plan de vida o etnodesarrollo busca la población étnica por municipio (encuestas diagnósticas, SIMAT, resguardos) y cuéntala con contarEnAnexo o calcularTablasExpediente. No lo propongas sin una cifra que lo sustente. Distingue la matrícula étnica de la ubicación de sedes en territorio de comunidades. Explica la evidencia territorial y las dudas por municipio para decisión del equipo.",
    "Para las cotizaciones mira el presupuesto y el documento técnico: un grupo por tipo de proveedor, tanto de los bienes con ficha técnica como de los servicios que presta una firma (gerencia, interventoría, formación).",
  ].join("\n");
}

function pedidoFicha(avisos: readonly string[], faltan: readonly string[], internas: readonly string[]) {
  return [
    `La ficha maestra quedó incompleta. Al revisarla salió esto:\n${avisos.map((a) => `- ${a}`).join("\n")}`,
    `Entrega solo estos campos: ${faltan.join(", ")}.`,
    `En "fuente" va el nombre exacto de un archivo del expediente, con su extensión, o una de estas fuentes internas: ${internas.join(", ")}. En "ubicacion", el campo, la página o la hoja donde se comprueba.`,
    "Decretos y Soportes admiten varios registros. En los demás, si hay cifras de distinto alcance (las sedes del proyecto y las del departamento), júntalas en un solo valor que diga a qué corresponde cada una.",
    "Usa lo que ya leíste y lo que trae el contexto. Omite solo el dato que no tenga evidencia o que siga en conflicto: no lo inventes.",
  ].join("\n\n");
}

export type PlanDeHugo = SalidaPlan & { anexo: FuenteAnexo | null; /** Por qué no quedó un anexo, si el último intento falló. */ motivoSinAnexo?: string | null; modelo: string; usage: { entrada: number; salida: number } };

/**
 * Hugo prepara el paquete: lee el expediente, define el anexo compartido con
 * las herramientas del Excel y propone los documentos que dependen del
 * expediente (secretaría del sector, alcaldes, plan de vida, cotizaciones).
 */
export async function planificarConHugo({
  insumos,
  internas,
  leerLibro,
  abortSignal,
}: {
  insumos: InsumosCertificados;
  /** Las fuentes que no son archivos y sí puede citar en la ficha maestra. */
  internas: readonly string[];
  leerLibro: ReturnType<typeof lectorDeLibros>;
  abortSignal?: AbortSignal;
}): Promise<PlanDeHugo> {
  const { proyecto, documentos, cobertura: { alcance } } = insumos;
  const anexo = herramientasAnexo(leerLibro, alcance);
  const herramientas: ToolSet = {
    ...herramientasBusquedaExpediente(expedienteBuscable(documentos)),
    leerDocumentoExpediente: herramientaLeerDocumento(documentos),
    ...herramientasReferencia({ modalidad: proyecto.modalidad }),
    calcular: herramientaCalcular,
    ...anexo.herramientas,
  };

  return propagateAttributes({ traceName: "planificar-certificados", sessionId: proyecto.id, tags: ["certificados", "plan"] }, async () => {
    const inicio = Date.now();
    const usage = { entrada: 0, salida: 0 };
    const sumar = (u: { inputTokens?: number; outputTokens?: number }) => {
      usage.entrada += u.inputTokens ?? 0;
      usage.salida += u.outputTokens ?? 0;
    };
    const mensajes: ModelMessage[] = [{ role: "user", content: `${await contextoProyecto(insumos)}\n\n${pedidoPlan(insumos)}` }];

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
        telemetry: { functionId: "planificar-certificados-lectura" },
      });
      sumar(lectura.totalUsage);
      mensajes.push(...lectura.response.messages);
      if (lectura.rawFinishReason !== "pause_turn") break;
    }

    // Sin anexo no hay tablas, cruce ni alcaldes por municipio: si Hugo no lo dejó definido, se le pide aparte una vez.
    if (!anexo.definido() && Date.now() - inicio < MAX_ANTES_DEL_ANEXO_MS && documentos.some((d) => /\.(xlsx|xlsm|xls|csv)$/i.test(d.nombre))) {
      mensajes.push({
        role: "user",
        content:
          "Todavía no hay un anexo definido. Mira con verHojasExcel el libro que tiene una fila por sede o activo y defínelo ahora con definirAnexo. Si devuelve un error, corrige las columnas y vuelve a llamarla. Si ningún libro sirve, dilo.",
      });
      const segunda = await generateText({
        model: await modelo("formulador"),
        instructions: INSTRUCCIONES_HUGO,
        messages: mensajes,
        tools: herramientas,
        stopWhen: [isStepCount(MAX_PASOS_ANEXO), () => anexo.definido() !== null],
        maxOutputTokens: 6_000,
        abortSignal,
        providerOptions: opcionesAnthropic({ effort: "low" }),
        telemetry: { functionId: "planificar-certificados-anexo" },
      });
      sumar(segunda.totalUsage);
      mensajes.push(...segunda.response.messages);
    }

    mensajes.push({
      role: "user",
      content:
        "Terminaste de leer. Entrega lo que propones para el paquete. Solo documentos que el expediente sustenta, con el ámbito como está en la ficha y el motivo con la cifra. El anexo es el que quedó definido con definirAnexo.",
    });
    const salida = await generateText({
      model: await modelo("formulador"),
      instructions: INSTRUCCIONES_HUGO,
      messages: mensajes,
      tools: herramientas,
      toolChoice: "none",
      output: Output.object({ schema: planCertificadosSchema }),
      maxOutputTokens: MAX_SALIDA_PLAN,
      abortSignal,
      providerOptions: opcionesAnthropic({ effort: "low" }),
      telemetry: { functionId: "planificar-certificados" },
    });
    sumar(salida.totalUsage);
    if (salida.finishReason !== "stop") throw new Error(`El plan terminó con finishReason=${salida.finishReason}`);

    // Un modelo puede entregar la lista en blanco aunque haya leído todo: se le pide otra vez, y sin lista no hay propuesta.
    let { propuestos, resumen } = salida.output;
    if (sinLista(propuestosValidos(propuestos, proyecto))) {
      const otra = await generateText({
        model: await modelo("formulador"),
        instructions: INSTRUCCIONES_HUGO,
        messages: [
          ...mensajes,
          {
            role: "user",
            content:
              "La lista de documentos llegó vacía o sin ámbito. Entrega solo el resumen y los documentos propuestos: la secretaría del sector si los bienes van a sus sedes, los certificados étnicos que correspondan y una cotización por cada grupo de proveedores (bienes con ficha técnica, servicios de una firma, gerencia e interventoría). Cada uno con su ámbito y su motivo.",
          },
        ],
        tools: herramientas,
        toolChoice: "none",
        output: Output.object({ schema: listaPlanSchema }),
        maxOutputTokens: MAX_SALIDA_PLAN,
        abortSignal,
        providerOptions: opcionesAnthropic({ effort: "low" }),
        telemetry: { functionId: "planificar-certificados-lista" },
      });
      sumar(otra.totalUsage);
      if (otra.finishReason !== "stop" || sinLista(propuestosValidos(otra.output.propuestos, proyecto))) {
        throw new Error("Hugo no entregó la lista de documentos del paquete. Prepara la propuesta otra vez.");
      }
      propuestos = otra.output.propuestos;
      resumen = otra.output.resumen.trim() || resumen;
    }

    // Un modelo puede dejar la ficha vacía y contar los datos solo en el resumen: se le piden una vez más, con lo que falló.
    let { ficha } = salida.output;
    const { pendientes } = salida.output;
    const revisada = construirFicha(fichaConAlcance(ficha, insumos.cobertura, "sedes o activos"), documentos, internas, null);
    const faltan = camposFaltantes(revisada.fichaMaestra.datos);
    if (faltan.length > 0) {
      try {
        const otra = await generateText({
          model: await modelo("formulador"),
          instructions: INSTRUCCIONES_HUGO,
          messages: [...mensajes, ...salida.response.messages, { role: "user", content: pedidoFicha(revisada.avisos, faltan, internas) }],
          tools: herramientas,
          toolChoice: "none",
          output: Output.object({ schema: fichaMaestraSchema }),
          maxOutputTokens: 4_000,
          abortSignal,
          providerOptions: opcionesAnthropic({ effort: "low" }),
          telemetry: { functionId: "planificar-certificados-ficha" },
        });
        sumar(otra.totalUsage);
        if (otra.finishReason === "stop") ficha = completarFicha(ficha, otra.output.ficha, faltan);
      } catch (err) {
        // El plan ya está: sin la segunda entrega quedan los avisos de lo que falta.
        if (abortSignal?.aborted) throw err;
        console.warn("planificar-certificados: no se pudo completar la ficha maestra:", err);
      }
    }

    return { ficha, propuestos, resumen, pendientes, anexo: anexo.definido(), motivoSinAnexo: anexo.definido() ? null : anexo.motivo(), modelo: await nombreModelo("formulador"), usage };
  });
}
