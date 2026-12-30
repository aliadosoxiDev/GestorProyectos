import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { CifraEstimadaFase, Presupuesto, ResultadoCorregible, RiesgoEvaluacion } from "@/db/schema";
import { cambiosDeLaEvaluacion, cumplimientoDe, evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import { resultadosEnEtapa, textoPendiente, type ContextoExigencia } from "@/features/evaluaciones/domain/exigencia";
import { evaluacionSinCambios, motivoParaNoEvaluar } from "@/features/evaluaciones/server/lanzar-evaluacion";
import { motivoParaNoRevisarEvaluacion } from "@/features/evaluaciones/server/revisar-evaluacion";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { motivoParaNoArmar } from "@/features/presupuesto/server/lanzar-armado";
import { aplicarEdicion, cifraDe, edicionCifraSchema, type EdicionEstimable } from "@/features/presupuesto/domain/edicion";
import { hoyEnColombia } from "@/features/presupuesto/domain/fecha";
import { cifrasDe, vaciosDe } from "@/features/presupuesto/domain/vacios";
import { origenCifra, textoPresupuesto } from "@/features/presupuesto/texto-agentes";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { corregirCifras } from "../domain/correcciones";
import type { RegistroEdiciones } from "../domain/edicion";
import { enEtapa, motivoProyectoCerrado } from "../domain/fases";
import { cotejarSoportes, type Lectura } from "../domain/soportes";
import { herramientasBusquedaExpediente } from "@/features/expediente/server/herramientas-expediente";
import { expedienteBuscable, herramientaLeerDocumento } from "@/features/expediente/server/leer-documento-expediente";
import { citaSchema, verificarCita } from "./cita-expediente";
import type { registroAccion } from "./conversar-fase";

/** Lo que Hugo hace con la evaluación y el presupuesto, en cualquier hilo del proyecto. */
export const TAREAS_ESTRUCTURACION = `Con el expediente, la evaluación y el presupuesto (Estructuración):
- Contestar: qué falta, por qué un requisito no cumple, qué debe traer un soporte, qué dice un documento, cómo quedó el presupuesto. Contesta con la evaluación, el presupuesto y el expediente de abajo. Para el detalle de un requisito (justificación, soportes que se revisaron y comprobaciones) usa leerRequisitos.
- Evaluar el expediente con evaluarExpediente: cuando el equipo lo pide o cuando subió documentos después de la última evaluación y quiere saber cómo queda. La evaluación corre aparte y tarda unos minutos. Si nada cambió desde la anterior, la herramienta te lo dice: cuéntale al equipo y ofrece evaluar de todos modos solo si lo pide.
- Proponer armar el presupuesto y el cronograma con armarPresupuesto: cuando el equipo lo pide, subió cotizaciones o estudios nuevos, o es el siguiente paso. Queda como tarjeta y se arma cuando una persona la confirma. Lo que el equipo corrigió a mano se conserva. Corre aparte y tarda unos minutos.
- Proponer aprobar la evaluación con proponerAprobarEvaluacion: cuando el equipo te lo pide ("apruébala", "pasemos a formulación") o cuando la evaluación espera revisión, los obligatorios cumplen y el equipo está conforme. Queda como tarjeta y, al confirmarla una persona, el proyecto pasa a Formulación. Si algo lo impide (cifras estimadas sin confirmar), la herramienta te dice qué: explícalo y ofrece resolverlo.
- Corregir un requisito con corregirRequisito: cuando el equipo muestra que el evaluador se equivocó en uno (leyó mal un soporte, no vio un documento, aplicó una condición que no es), en una evaluación que espera revisión. Antes revisa el requisito con leerRequisitos y el documento con leerDocumentoExpediente: corrige solo con lo que dicen los documentos, no con lo que el equipo cuenta que tiene. Se guarda al terminar tu respuesta y el equipo lo puede deshacer. Si cambiaron o llegaron varios soportes, mejor vuelve a evaluar.
- Llenar vacíos del presupuesto con un estimado, con estimarCifras: solo cuando el equipo te lo pide en este chat ("llénalo con un estimado", "pon un valor aproximado"). Primero mira los vacíos con vaciosPresupuesto. Después busca referencias: precios en internet (SECOP, Colombia Compra Eficiente, listas de precios oficiales de la región), lo que dicen el expediente y la ficha, y la norma de la biblioteca. Cada estimado lleva su base en una frase: la página o el proceso de donde sale el precio, o el supuesto de la cantidad ("12 sedes, una por cada institución que nombra la ficha"). Si no encuentras de dónde sacarlo, dilo y déjalo vacío: mejor un vacío que un número sin base. Solo llena vacíos: lo que ya tiene valor no lo cambias.
- Corregir cifras del presupuesto que ya tienen valor (o llenar un vacío con la cifra de un documento), con corregirCifras: cuando el equipo te dice la cifra correcta ("el precio del portátil es 3.200.000") o te pide corregirla con un documento del expediente. Primero mira las cifras con leerCifrasPresupuesto, que da su clave, valor y origen. Cada corrección lleva su fuente: la cita del documento (nombre exacto y frase literal de leerDocumentoExpediente en este turno, que traiga el número) o dichoPorEquipo si el equipo te dijo la cifra en el chat. Lo que escribió el equipo no lo cambias salvo que el equipo te lo diga. Se guarda al terminar tu respuesta, el equipo lo puede deshacer y el documento técnico en revisión toma la cifra nueva.
- Evalúa, corrige un requisito o cambia cifras solo si el equipo lo pide o lo confirma. Si crees que conviene, propónlo y ofrécelo con sugerirRespuestas. Las tarjetas (armar, aprobar) sí las puedes dejar cuando son el siguiente paso claro: nada pasa hasta que una persona confirme.

Por tu cuenta no cambias cifras del presupuesto: solo los estimados y las correcciones que el equipo pide o confirma, cada una con su fuente. Si encuentras en el expediente una cifra distinta de la que hay, cuéntale al equipo la diferencia con el documento y ofrece corregirla. Cuando estimes, dile al equipo cuáles llenaste y que quedan marcadas en ámbar como estimadas: mientras haya una sin confirmar, el proyecto no pasa a Formulación ni sale el certificado de precios. Para confirmarla, el equipo la revisa en la tabla y la guarda, o escribe la cifra real.

Criterios clave al revisar o discutir el presupuesto con el equipo:
- En Obras por Impuestos el contribuyente aporta el impuesto que pagaría a la DIAN y asumiría con recursos propios cualquier sobrecosto o retraso. Vigila que el presupuesto tenga holgura dentro de los márgenes evaluables y un rubro contingente bien justificado para cubrir imprevistos o dilataciones de 2 a 3 meses (sosteniendo gerencia e interventoría), además de riesgos de TRM en equipos importados, cambio de honorarios entre vigencias, factor multiplicador, costos fiduciarios, pólizas e impuestos (IVA, GMF, ICA).
- Revisa siempre si la línea y el ministerio permiten costos de formulación y estructuración para proponérselos y resaltárselos al equipo. En proyectos donde el ministerio no permite formulación (como dotación de tecnología y mobiliario en educación), verifica que la gerencia quede bien fortalecida en equipo y recursos para generar economías de escala y déjale al equipo en el chat tu comentario interno sobre lo estimado para el equipo de formulación. Ese comentario es estrictamente interno: nunca va al documento técnico, a la MGA ni a terceros.`;

const VEREDICTO: Record<string, string> = {
  cumple: "cumple",
  parcial: "parcial",
  no_cumple: "no cumple",
  no_aplica: "no aplica",
};

function textoRiesgo(r: RiesgoEvaluacion) {
  return `- ${r.severidad ? `[${r.severidad}] ` : ""}${r.codigo ? `${r.codigo}: ` : ""}${r.descripcion}`;
}

/** La evaluación vigente como la lee Hugo: el resumen, lo que no cumple y los riesgos. El detalle va por leerRequisitos. */
/** Qué cambió en el expediente desde la evaluación, para que Hugo no la tome como vigente. Vacío si nada. */
function avisoCambios(contexto: ContextoFase): string {
  const entrada = { documentos: contexto.documentos, evaluacion: contexto.evaluacion ?? undefined };
  if (!evaluacionDesactualizada(entrada)) return "";
  const cambios = cambiosDeLaEvaluacion(entrada);
  if (!cambios) return "Se subieron documentos después de esta evaluación: puede no reflejarlos.";
  const partes = [
    cambios.nuevos.length > 0 ? `documentos nuevos: ${cambios.nuevos.join(", ")}` : "",
    cambios.actualizados.length > 0 ? `con versión nueva: ${cambios.actualizados.join(", ")}` : "",
    cambios.eliminados.length > 0 ? `eliminados: ${cambios.eliminados.join(", ")}` : "",
  ].filter(Boolean);
  return [
    `El expediente cambió después de esta evaluación (${partes.join(". ")}).`,
    cambios.requisitos.length > 0 ? `Requisitos que el cambio puede afectar: ${cambios.requisitos.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** De dónde sale lo que pide un requisito, si no es un soporte que el equipo sube. */
function origenRequisito({ verificaCon, responsable }: { verificaCon: string; responsable: string | null }): string {
  if (verificaCon === "modelo") return " Lo produce el gestor.";
  if (verificaCon === "tercero") return ` Lo expide ${responsable ?? "un tercero"}: solo se puede pedir.`;
  return "";
}

function textoEvaluacion(evaluacion: ContextoFase["evaluacion"], aviso: string, corregidos: string[], exigencia: ContextoExigencia): string {
  if (!evaluacion) return "=== EVALUACIÓN DEL EXPEDIENTE ===\nTodavía no se ha evaluado.";
  const fecha = evaluacion.createdAt.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });
  const cabecera = `=== EVALUACIÓN DEL EXPEDIENTE (${evaluacion.estado}, del ${fecha}) ===`;
  if (evaluacion.estado === "pendiente" || evaluacion.estado === "en_curso") return `${cabecera}\nLa evaluación está corriendo.`;
  if (evaluacion.estado === "fallida") return `${cabecera}\nLa evaluación falló: ${evaluacion.error ?? "sin detalle"}.`;
  const resultados = resultadosEnEtapa(evaluacion.resultados, exigencia).sort((a, b) => a.codigo.localeCompare(b.codigo));
  const { cumplen, evaluables } = cumplimientoDe(resultados);
  const linea = (r: (typeof resultados)[number]) =>
    `- ${r.codigo} ${r.nombre}${r.obligatorio ? "" : " (opcional)"}: ${VEREDICTO[r.veredictoEvaluador]}${r.veredicto === "pendiente" ? `. ${textoPendiente(r.requisito.exigibleDesde)}` : ""}.${origenRequisito(r.requisito)}${r.accionRequerida ? ` Acción: ${r.accionRequerida}` : ""}`;
  const pendientes = resultados.filter((r) => r.veredicto === "parcial" || r.veredicto === "no_cumple").map(linea);
  const porEtapa = resultados.filter((r) => r.veredicto === "pendiente").map(linea);
  return [
    cabecera,
    `${cumplen} de ${evaluables} requisitos cumplen.`,
    evaluacion.resumen ? `Resumen: ${evaluacion.resumen}` : "",
    aviso,
    corregidos.length > 0 ? `Requisitos corregidos desde el chat: ${corregidos.join(", ")}. El resumen y los riesgos son de antes de corregirlos.` : "",
    pendientes.length > 0 ? `Requisitos que no cumplen del todo:\n${pendientes.join("\n")}` : "Todos los requisitos que ya se exigen cumplen.",
    porEtapa.length > 0
      ? `Requisitos que faltan pero todavía no se exigen en esta etapa (no cuentan en contra ni impiden aprobar la evaluación, pero sí declarar el proyecto listo):\n${porEtapa.join("\n")}`
      : "",
    evaluacion.riesgos.length > 0 ? `Riesgos:\n${evaluacion.riesgos.map(textoRiesgo).join("\n")}` : "",
    evaluacion.comentarioRevision ? `Comentario de la revisión: ${evaluacion.comentarioRevision}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function textoPresupuestoFase({ proyecto, presupuesto, idea, alcance }: ContextoFase): string {
  const fila = conEstadoVigente(presupuesto, new Date());
  const cabecera = "=== PRESUPUESTO Y CRONOGRAMA ===";
  if (!fila) return `${cabecera}\nNadie los ha armado todavía.`;
  const estado =
    fila.estado === "armando" ? "Hugo los está armando ahora." : fila.estado === "fallido" ? `El último armado no terminó: ${fila.error ?? "sin detalle"}.` : "";
  if (!fila.presupuesto) return [cabecera, estado || "Nadie los ha armado todavía."].join("\n");
  return [
    cabecera,
    estado,
    textoPresupuesto({
      presupuesto: fila.presupuesto,
      cronograma: fila.cronograma,
      opcion: proyecto.opcion,
      fase: proyecto.fase,
      tipologia: proyecto.tipologia,
      costoEstimado: idea?.costoEstimado?.rango ?? null,
      alcance,
    }),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Lo de Estructuración como lo lee Hugo: la evaluación con lo que cambió desde ella y el presupuesto. */
export function seccionesEstructuracion(contexto: ContextoFase, corregidos: string[] = []): string[] {
  return [
    textoEvaluacion(contexto.evaluacion, avisoCambios(contexto), corregidos, { estado: contexto.proyecto.estado, origen: contexto.proyecto.origen }),
    textoPresupuestoFase(contexto),
  ];
}

/** Cuántas cifras puede estimar Hugo en una llamada. */
const MAX_CIFRAS_ESTIMADAS = 60;

/** Cuántas cifras puede corregir Hugo en una llamada. */
const MAX_CIFRAS_CORREGIDAS = 30;

/** Cuántas cifras lista leerCifrasPresupuesto de una vez. */
const MAX_CIFRAS_LISTADAS = 80;

/** Minúsculas y sin tildes, para buscar una cifra por su nombre. */
const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** El presupuesto con los estimados que Hugo ya anotó en este turno. */
function conEstimadosDelTurno(presupuesto: Presupuesto, cifras: CifraEstimadaFase[]): Presupuesto {
  return cifras.reduce((p, c) => aplicarEdicion(p, c.donde as unknown as EdicionEstimable, c.fuente) ?? p, presupuesto);
}

/** Las herramientas de Estructuración: leer el expediente y los requisitos, corregir uno, estimar cifras y dejar lista la evaluación o el presupuesto. */
export function herramientasEstructuracion(
  contexto: ContextoFase,
  registro: ReturnType<typeof registroAccion>,
  ediciones: RegistroEdiciones,
  /** Donde quedan las lecturas del expediente del turno, para cotejar citas. Se comparte con las herramientas del modelo. */
  lecturas: Lectura[] = [],
  /** Quien escribió el mensaje que Hugo contesta: una cifra que dice en el hilo queda como del equipo. */
  autor: string | null = null,
) {
  const proyectoId = contexto.proyecto.id;
  const evaluacion = contexto.evaluacion;

  /** El presupuesto que se puede estimar ahora, o el motivo para no hacerlo. */
  const presupuestoEstimable = (): { presupuesto: Presupuesto } | { error: string } => {
    const cerrado = motivoProyectoCerrado(contexto.proyecto.estado);
    if (cerrado) return { error: cerrado };
    const fila = conEstadoVigente(contexto.presupuesto, new Date());
    if (!fila?.presupuesto) return { error: "Todavía no hay presupuesto. Propón armarlo primero con armarPresupuesto." };
    if (fila.estado === "armando") return { error: "Hugo está armando el presupuesto: espera a que termine para estimar lo que quede vacío." };
    return { presupuesto: conEstimadosDelTurno(fila.presupuesto, ediciones.estimadas(proyectoId)) };
  };

  return {
    ...herramientasBusquedaExpediente(expedienteBuscable(contexto.documentos), (pasajes) =>
      lecturas.push(...pasajes.map((p) => ({ documento: p.titulo, texto: p.fragmento, paginas: p.pagina === null ? null : String(p.pagina), pasaje: true }))),
    ),
    leerDocumentoExpediente: herramientaLeerDocumento(contexto.documentos, (lectura) => lecturas.push(lectura)),

    leerRequisitos: tool({
      description:
        "Trae el detalle de requisitos de la última evaluación: veredicto, justificación, documentos que lo soportan, acción requerida y las comprobaciones con su evidencia. " +
        "Pasa los códigos que necesitas (por ejemplo ['R-03', 'S-12']), o ninguno para los que no cumplen del todo.",
      inputSchema: z.object({ codigos: z.array(z.string()).max(20).optional() }),
      execute: async ({ codigos }) => {
        const resultados = (evaluacion?.resultados ?? []).map((r) => ({ ...r, ...ediciones.requisito(evaluacion!.id, r.codigo) }));
        if (resultados.length === 0) return { error: "No hay una evaluación con resultados." };
        const pedidos = codigos?.length
          ? resultados.filter((r) => codigos.some((c) => c.trim().toLowerCase() === r.codigo.toLowerCase()))
          : resultados.filter((r) => r.veredicto === "parcial" || r.veredicto === "no_cumple");
        if (pedidos.length === 0) return { error: "Ninguno de esos códigos está en la evaluación." };
        return {
          requisitos: pedidos.map((r) => ({
            codigo: r.codigo,
            nombre: r.nombre,
            obligatorio: r.obligatorio,
            veredicto: VEREDICTO[r.veredicto],
            seExigeDesde: r.requisito.exigibleDesde,
            origen: origenRequisito(r.requisito).trim() || "Soporte del expediente.",
            justificacion: r.justificacion,
            soportes: r.documentosSoporte,
            accion: r.accionRequerida,
            comprobaciones: r.comprobaciones.map((c) => ({ pregunta: c.pregunta, respuesta: c.respuesta, evidencia: c.evidencia })),
          })),
        };
      },
    }),

    corregirRequisito: tool({
      description:
        "Corrige el resultado de un requisito en la evaluación que espera revisión: veredicto, justificación, acción requerida y documentos que lo soportan. " +
        "Pasa el resultado completo como debe quedar. Úsala solo si el equipo la pide o la confirma y los documentos del expediente lo respaldan.",
      inputSchema: z.object({
        codigo: z.string().describe("Código del requisito, como R-03."),
        veredicto: z.enum(["cumple", "parcial", "no_cumple", "no_aplica"]),
        justificacion: z.string().trim().min(1).max(3000).describe("Por qué, con el documento y la página que lo muestran."),
        accionRequerida: z.string().max(1000).nullable().describe("Qué falta para que cumpla, o null si cumple o no aplica."),
        citas: z
          .array(z.object({ documento: z.string(), fragmento: z.string().max(500) }))
          .max(20)
          .describe("Nombre exacto y frase literal de 12 a 500 caracteres de leerDocumentoExpediente en este turno. Solo no_cumple admite una lista vacía por falta de soporte."),
      }),
      execute: async ({ codigo, veredicto, justificacion, accionRequerida, citas }) => {
        const cerrado = motivoProyectoCerrado(contexto.proyecto.estado);
        if (cerrado) return { error: cerrado };
        if (!evaluacion || evaluacion.estado !== "esperando_revision") {
          return { error: "Solo se corrige una evaluación que espera revisión. Si no hay una, propón evaluar el expediente." };
        }
        const original = evaluacion.resultados.find((r) => r.codigo.toLowerCase() === codigo.trim().toLowerCase());
        if (!original) return { error: `El requisito ${codigo} no está en la evaluación.` };
        const soportes = cotejarSoportes(veredicto, citas, lecturas);
        if ("error" in soportes) return soportes;
        const antes: ResultadoCorregible = ediciones.requisito(evaluacion.id, original.codigo) ?? {
          veredicto: original.veredicto,
          justificacion: original.justificacion,
          accionRequerida: original.accionRequerida,
          documentosSoporte: original.documentosSoporte,
        };
        const despues: ResultadoCorregible = {
          veredicto,
          justificacion: [justificacion, ...soportes.referencias].join("\n"),
          accionRequerida: veredicto === "cumple" || veredicto === "no_aplica" ? null : accionRequerida?.trim() || null,
          documentosSoporte: soportes.documentos,
        };
        const anotado = ediciones.anotar({ tipo: "requisito", evaluacionId: evaluacion.id, codigo: original.codigo, nombre: original.nombre, antes, despues });
        if ("error" in anotado) return anotado;
        return {
          ok: true,
          cambio: `el requisito ${original.codigo}`,
          aviso: "Se guarda al terminar tu respuesta y el equipo lo puede deshacer. Cuéntale qué corregiste y con qué documento.",
        };
      },
    }),

    vaciosPresupuesto: tool({
      description:
        "Lista las cifras vacías del presupuesto que se pueden estimar (precios, cantidades, costeo de gerencia e interventoría, pólizas y fiducia), con su clave, qué son y en qué se miden. " +
        "Úsala antes de estimarCifras.",
      inputSchema: z.object({}),
      execute: async () => {
        const leido = presupuestoEstimable();
        if ("error" in leido) return leido;
        const vacios = vaciosDe(leido.presupuesto);
        if (vacios.length === 0) return { vacios: [], aviso: "El presupuesto no tiene cifras vacías." };
        return { vacios: vacios.map(({ clave, etiqueta, medida }) => ({ clave, cifra: etiqueta, medida })) };
      },
    }),

    estimarCifras: tool({
      description:
        "Llena cifras vacías del presupuesto con un estimado, marcado como estimado por confirmar. Se guarda al terminar tu respuesta y el equipo lo puede deshacer. " +
        "Úsala solo si el equipo te pidió un estimado en este chat. Cada cifra lleva la clave de vaciosPresupuesto, el valor y la base del estimado. " +
        "Pesos sin IVA y sin separadores de miles. Porcentajes en fracción: 0.08 es 8 %.",
      inputSchema: z.object({
        cifras: z
          .array(
            z.object({
              clave: z.string().describe("La clave de la cifra, tal como la da vaciosPresupuesto."),
              valor: z.number().nonnegative(),
              base: z
                .string()
                .min(10)
                .max(500)
                .describe("De dónde sale, en una frase: la página o el proceso del precio con su URL, o el supuesto de la cantidad."),
            }),
          )
          .min(1)
          .max(MAX_CIFRAS_ESTIMADAS),
      }),
      execute: async ({ cifras }) => {
        const leido = presupuestoEstimable();
        if ("error" in leido) return leido;
        const vacios = new Map(vaciosDe(leido.presupuesto).map((v) => [v.clave, v]));
        const fecha = hoyEnColombia();
        const anotadas: CifraEstimadaFase[] = [];
        const rechazadas: string[] = [];
        for (const { clave, valor, base } of cifras) {
          const vacio = vacios.get(clave.trim());
          if (!vacio) {
            rechazadas.push(`${clave}: no es una cifra vacía. Revisa vaciosPresupuesto.`);
            continue;
          }
          const donde = edicionCifraSchema.safeParse({ ...vacio.destino, valor });
          if (!donde.success) {
            rechazadas.push(`${clave}: el valor no sirve para ${vacio.etiqueta} (${vacio.medida}).`);
            continue;
          }
          vacios.delete(vacio.clave);
          // La fuente que tenía el vacío, para devolverla al deshacer.
          const antes = cifraDeVacio(leido.presupuesto, vacio.destino);
          anotadas.push({
            donde: donde.data as CifraEstimadaFase["donde"],
            etiqueta: vacio.etiqueta,
            antes,
            fuente: { origen: "estimado", referencia: base.trim(), fecha },
          });
        }
        if (anotadas.length === 0) return { error: `No se estimó ninguna cifra. ${rechazadas.join(" ")}` };
        const anotado = ediciones.anotar({ tipo: "presupuesto", proyectoId, cifras: anotadas });
        if ("error" in anotado) return anotado;
        return {
          ok: true,
          cambio: `${anotadas.length === 1 ? "una cifra" : `${anotadas.length} cifras`} del presupuesto con un estimado`,
          ...(rechazadas.length > 0 ? { rechazadas } : {}),
          aviso: `Se guarda al terminar tu respuesta y el equipo lo puede deshacer. Cuéntale qué estimaste y con qué base, y que debe confirmar los estimados en la tabla antes de ${
            enEtapa("estructuracion", contexto.proyecto.estado) ? "pasar a Formulación" : "declarar el proyecto listo"
          }.${contexto.formulacion?.estado === "esperando_revision" ? " El documento técnico en revisión toma las cifras nuevas: se vuelve a validar y a armar solo." : ""}`,
        };
      },
    }),

    leerCifrasPresupuesto: tool({
      description:
        "Lista las cifras del presupuesto que se pueden estimar o corregir (precios, cantidades, costeo de gerencia e interventoría, pólizas y fiducia) con su clave, qué son, en qué se miden, su valor y su origen. " +
        "Con `buscar` trae solo las que nombran ese texto (un ítem, un componente, un rol). Úsala antes de corregirCifras.",
      inputSchema: z.object({ buscar: z.string().max(100).optional().describe("Parte del nombre de la cifra, como 'portátil' o 'interventoría'.") }),
      execute: async ({ buscar }) => {
        const leido = presupuestoEstimable();
        if ("error" in leido) return leido;
        const texto = buscar ? normalizar(buscar) : "";
        const cifras = cifrasDe(leido.presupuesto).filter((c) => !texto || normalizar(c.etiqueta).includes(texto));
        if (cifras.length === 0) return { error: buscar ? `Ninguna cifra nombra «${buscar}».` : "El presupuesto no tiene cifras que se puedan corregir." };
        const mostradas = cifras.slice(0, MAX_CIFRAS_LISTADAS);
        return {
          cifras: mostradas.map((c) => ({ clave: c.clave, cifra: c.etiqueta, medida: c.medida, valor: c.valor, origen: origenCifra(c.fuente) })),
          ...(cifras.length > mostradas.length ? { aviso: `Hay ${cifras.length} cifras: usa buscar para ver las demás.` } : {}),
        };
      },
    }),

    corregirCifras: tool({
      description:
        "Cambia cifras del presupuesto en su sitio, con su fuente: una que ya tiene valor o un vacío cuya cifra trae un documento. Se guarda al terminar tu respuesta y el equipo lo puede deshacer. " +
        "Cada cifra lleva la clave de leerCifrasPresupuesto, el valor y su fuente: `cita` (un documento que leíste o encontraste con buscarEnExpediente en este turno, donde esté el número) o `dichoPorEquipo` si el equipo te la dijo en el chat. " +
        "Pesos sin IVA y sin separadores de miles. Porcentajes en fracción: 0.08 es 8 %. Úsala solo si el equipo pide o confirma la corrección.",
      inputSchema: z.object({
        cifras: z
          .array(
            z.object({
              clave: z.string().describe("La clave de la cifra, tal como la da leerCifrasPresupuesto."),
              valor: z.number().nonnegative(),
              cita: citaSchema.optional(),
              dichoPorEquipo: z.boolean().optional().describe("El equipo te dijo esta cifra en el chat."),
              motivo: z.string().min(10).max(500).describe("Por qué cambia, en una frase: qué decía antes y qué dice el documento o el equipo."),
            }),
          )
          .min(1)
          .max(MAX_CIFRAS_CORREGIDAS),
      }),
      execute: async ({ cifras }) => {
        const leido = presupuestoEstimable();
        if ("error" in leido) return leido;
        const { anotadas, rechazadas } = corregirCifras(leido.presupuesto, cifras, {
          autor,
          fecha: hoyEnColombia(),
          verificar: (cita, numeros) => verificarCita(contexto.documentos, lecturas, cita, numeros),
        });
        if (anotadas.length === 0) return { error: `No se corrigió ninguna cifra. ${rechazadas.join(" ")}` };
        const anotado = ediciones.anotar({ tipo: "presupuesto", proyectoId, cifras: anotadas });
        if ("error" in anotado) return anotado;
        return {
          ok: true,
          cambio: `${anotadas.length === 1 ? "una cifra" : `${anotadas.length} cifras`} del presupuesto`,
          ...(rechazadas.length > 0 ? { rechazadas } : {}),
          aviso: `Se guarda al terminar tu respuesta y el equipo lo puede deshacer. Cuéntale qué cifras cambiaste, de cuánto a cuánto y con qué fuente.${
            contexto.formulacion?.estado === "esperando_revision" ? " El documento técnico en revisión toma las cifras nuevas: se vuelve a validar y a armar solo." : ""
          }`,
        };
      },
    }),

    evaluarExpediente: tool({
      description:
        "Deja lista la evaluación del expediente contra el catálogo de requisitos, que se lanza al terminar tu respuesta y tarda unos minutos. " +
        "Úsala solo si el equipo la pide o la confirma. Con `forzar` se repite aunque nada haya cambiado desde la anterior.",
      inputSchema: z.object({ forzar: z.boolean().optional() }),
      execute: async ({ forzar }) => {
        const cerrado = motivoProyectoCerrado(contexto.proyecto.estado);
        if (cerrado) return { error: cerrado };
        if (contexto.documentos.length === 0) return { error: "El expediente no tiene documentos: no hay nada que evaluar." };
        const motivo = await motivoParaNoEvaluar(proyectoId);
        if (motivo) return { error: motivo };
        if (!forzar) {
          const evaluadaEn = await evaluacionSinCambios(proyectoId);
          if (evaluadaEn) {
            return {
              error: `Nada de lo que lee el evaluador cambió desde la evaluación del ${evaluadaEn.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" })}: repetirla solo movería el resultado por azar. Si el equipo insiste, usa forzar.`,
            };
          }
        }
        return registro.anotar({ tipo: "evaluar", indicaciones: null, ...(forzar ? { forzar: true } : {}) });
      },
    }),

    armarPresupuesto: tool({
      description:
        "Propone armar el presupuesto y el cronograma con el expediente y la idea aprobada: queda como tarjeta bajo tu respuesta y se arma cuando una persona la confirma. Tarda unos minutos. " +
        "Lo que el equipo corrigió a mano se conserva.",
      inputSchema: z.object({}),
      execute: async () => {
        const cerrado = motivoProyectoCerrado(contexto.proyecto.estado);
        if (cerrado) return { error: cerrado };
        const motivo = await motivoParaNoArmar(proyectoId);
        if (motivo) return { error: motivo };
        if (conEstadoVigente(contexto.presupuesto, new Date())?.estado === "armando") return { error: "Hugo ya está armando el presupuesto." };
        return registro.anotar({ tipo: "armar_presupuesto", indicaciones: null });
      },
    }),

    proponerAprobarEvaluacion: tool({
      description:
        "Propone aprobar la evaluación que espera revisión y pasar el proyecto a Formulación: queda como tarjeta bajo tu respuesta y una persona la confirma con un clic. " +
        "Si algo lo impide, devuelve el motivo en vez de la tarjeta.",
      inputSchema: z.object({
        nota: z.string().max(2000).optional().describe("La nota de la revisión, si el equipo dijo algo que deba quedar con la aprobación."),
      }),
      execute: async ({ nota }) => {
        if (!enEtapa("estructuracion", contexto.proyecto.estado)) return { error: "El proyecto no está en Estructuración: la evaluación ya no se aprueba." };
        if (evaluacion?.estado !== "esperando_revision") return { error: "No hay una evaluación esperando revisión: primero hay que evaluar el expediente." };
        const motivo = await motivoParaNoRevisarEvaluacion({ evaluacionId: evaluacion.id, proyectoId, aprobada: true });
        if (motivo) return { error: motivo };
        return registro.anotar({ tipo: "aprobar_evaluacion", indicaciones: nota?.trim() || null, sobre: { id: evaluacion.id } });
      },
    }),
  };
}

/** La fuente que tiene hoy un vacío del presupuesto. */
function cifraDeVacio(presupuesto: Presupuesto, destino: ReturnType<typeof vaciosDe>[number]["destino"]) {
  return cifraDe(presupuesto, { ...destino, valor: null } as EdicionEstimable)?.fuente ?? null;
}
