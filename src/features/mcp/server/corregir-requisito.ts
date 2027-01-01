import "server-only";
import { z } from "zod";
import type { EdicionFase, RespuestaComprobacion, ResultadoComprobacion, ResultadoCorregible } from "@/db/schema";
import { motivoProyectoCerrado } from "@/features/agentes/domain/fases";
import { cambiosVigentes, mismoValor, NOMBRE_VEREDICTO } from "@/features/agentes/domain/edicion";
import { cotejarSoportes, ubicarCita } from "@/features/agentes/domain/soportes";
import { lecturasDeCitas } from "@/features/agentes/server/lecturas-de-citas";
import { PREFIJO_CHAT_CLAUDE } from "@/features/conversaciones/hilos";
import { accionPorComprobaciones, justificacionPorComprobaciones, veredictoPorComprobaciones } from "@/features/evaluaciones/domain/comprobaciones";
import { herramientaBuscarEnExpediente } from "@/features/expediente/server/herramientas-expediente";
import { expedienteBuscable, type DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { huellaTexto, mismoConcepto } from "@/lib/ai/recuperacion";
import { seContradice } from "../contradiccion";
import { entregaGuardada, guardarCambio } from "../data/guardar-cambio";
import { listarEdiciones } from "../data/listar-ediciones";
import { obtenerEvaluacion, type EvaluacionCompleta } from "../data/obtener-evaluacion";
import { dondeReune, terminosDeAusencia } from "../terminos-ausencia";
import { correr, DESAPARECIO } from "./herramienta-mcp";
import { DESHACER, motivoSinGuardar, notaDeClaude, versionVieja, YA_ESTABA } from "./respuesta-cambio";

type Resultado = EvaluacionCompleta["resultados"][number];

const citaSchema = z.object({
  documento: z.string().trim().min(1).max(300),
  fragmento: z.string().trim().min(12).max(500).describe("Frase literal del documento."),
});
const buscadoSchema = z.array(z.string().trim().min(3).max(60)).min(1).max(4);

export const correccionSchema = z.object({
  codigo: z.string().trim().min(1).max(40),
  version: z.string().trim().min(1).max(40).describe("La del requisito, como sale en leerGuiaRevision."),
  respuestas: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60),
        respuesta: z.enum(["si", "no", "no_aplica"]),
        explicacion: z.string().trim().min(10).max(600).describe("Qué dice el documento o qué falta."),
        cita: citaSchema.optional().describe("Obligatoria con «si»."),
        buscado: buscadoSchema.optional().describe("Otros nombres de lo que se pide, para buscarlos también. Sin cita, el servidor ya busca las palabras de la pregunta."),
      }),
    )
    .max(40)
    .optional()
    .describe("Si el requisito trae comprobaciones: una por cada una. El veredicto lo calcula el código."),
  juicio: z
    .object({
      veredicto: z.enum(["cumple", "parcial", "no_cumple", "no_aplica"]),
      justificacion: z.string().trim().min(20).max(2000),
      falta: z.string().trim().min(5).max(800).optional().describe("Qué aportar, si es parcial o no cumple."),
      citas: z.array(citaSchema).max(10).optional(),
      buscado: buscadoSchema.optional().describe("Con no_cumple sin citas: otros nombres para buscar también."),
    })
    .optional()
    .describe("Solo si el requisito no trae comprobaciones."),
  ilegibles: z.array(z.string().trim().min(1).max(300)).max(10).optional().describe("Documentos que salieron por su nombre y que leerDocumentoExpediente no pudo leer. Queda escrito que una persona los mire."),
  comprobante: z.string().trim().max(40).optional().describe("El que devolvió la comparación. Mándalo, con la misma entrada, solo si la persona la vio y pidió guardar."),
});
export type Correccion = z.infer<typeof correccionSchema>;

/** Cambia cada vez que alguien corrige el requisito o deshace una corrección. */
const versionDe = (evaluacionId: string, r: Resultado) => `${evaluacionId.slice(0, 8)}-${r.updatedAt.getTime().toString(36)}`;

/** La última evaluación, si se puede corregir ahora. */
async function evaluacionCorregible(proyectoId: string) {
  const [estado, evaluacion] = await Promise.all([obtenerEstadoProyecto(proyectoId), obtenerEvaluacion(proyectoId)]);
  if (!estado) return DESAPARECIO;
  const cerrado = motivoProyectoCerrado(estado);
  if (cerrado) return { error: cerrado };
  if (!evaluacion) return { error: "El expediente todavía no se ha evaluado. Se pide en la app." };
  if (evaluacion.estado !== "esperando_revision") return { error: "La última evaluación no está en revisión: solo se corrige mientras espera que el equipo la apruebe." };
  return evaluacion;
}

/** Donde una segunda lectura cambia algo: las corridas no coincidieron, quedó a medias o es un obligatorio que se da por cumplido. */
const esDudoso = (r: Resultado) =>
  r.discrepancias.length > 0 ||
  seContradice(r) ||
  r.comprobaciones.some((c) => c.votos && Object.values(c.votos).filter((n) => n > 0).length > 1) ||
  r.veredicto === "parcial" ||
  (r.veredicto === "cumple" && r.obligatorio);

/**
 * Lo dudoso de la evaluación, sin el veredicto de Hugo ni por qué está en la
 * lista: saberlo inclina la respuesta. Un requisito que nombre la persona sale
 * aunque no sea dudoso.
 */
export async function guiaDeEvaluacion(proyectoId: string, codigo?: string) {
  const evaluacion = await evaluacionCorregible(proyectoId);
  if (!("resultados" in evaluacion)) return evaluacion;
  const corregidos = new Set(cambiosVigentes(await listarEdiciones(proyectoId), { evaluacionId: evaluacion.id }));
  const ordenados = evaluacion.resultados.toSorted((a, b) => a.requisito.orden - b.requisito.orden);
  const elegidos = codigo ? ordenados.filter((r) => r.codigo.toLowerCase() === codigo.toLowerCase()) : ordenados.filter((r) => esDudoso(r) && (!corregidos.has(r.codigo) || seContradice(r)));
  if (codigo && elegidos.length === 0) return { error: `El requisito ${codigo} no está en la evaluación.`, codigos: ordenados.map((r) => r.codigo) };
  const resto = ordenados.filter((r) => !elegidos.includes(r) && !corregidos.has(r.codigo));
  return {
    pieza: "evaluacion",
    comoSeRevisa: [
      "Lee el expediente y responde cada requisito por tu cuenta. El veredicto de Hugo no está aquí a propósito: sale al entregar. No lo busques antes en leerEvaluacion, porque te inclina la respuesta.",
      "Un requisito por llamada, con corregirRequisito y la `version` de esta guía. La primera llamada solo compara: muéstrale a la persona en qué coinciden y en qué no. Devuelve un `comprobante`: repite la entrega con él solo si ella pide guardar.",
      "Que otro documento mencione, cite o liste un certificado no es el certificado: la respuesta es «no».",
      "Para un «no», si algún documento toca el tema cítalo en `cita`, con la frase que muestra que no alcanza. Sin cita, el servidor busca lo que falta y devuelve la entrega si encuentra algo.",
      "No agregues exigencias que no estén en la pregunta. «no_aplica» solo sirve si la comprobación trae condición.",
      "Lo que el equipo cuenta en el chat no es soporte. Si el documento existe, pide que lo suban.",
    ],
    requisitos: elegidos.map((r) => ({
      codigo: r.codigo, nombre: r.nombre, obligatorio: r.obligatorio, pide: r.requisito.descripcion, loExpide: r.requisito.responsable, version: versionDe(evaluacion.id, r),
      ...(seContradice(r) && { aviso: "Lo guardado se contradice: el veredicto no es el que sale de sus respuestas. Díselo a la persona y respóndelo todo de nuevo." }),
      ...(r.comprobaciones.length > 0
        ? { comprobaciones: r.comprobaciones.map(({ id, pregunta, fuente, condicion }) => ({ id, pregunta, fuente, condicion })) }
        : { sinComprobaciones: "No tiene lista: el veredicto es tu juicio y así se le muestra al equipo. Usa `juicio`." }),
    })),
    ...(!codigo && {
      otros: resto.map((r) => ({ codigo: r.codigo, nombre: r.nombre })),
      sobreLosOtros: "Hugo fue claro en estos y por eso no traen su guía. Puede equivocarse igual: si al leer el expediente ves un documento que sirva para uno, aunque tenga otro nombre, o que lo desmienta, pide su guía con `codigo` y respóndelo también, sin mirar antes qué puso Hugo en leerEvaluacion. No hace falta que la persona lo nombre. Los demás no los revises uno por uno: para eso Hugo vuelve a evaluar. Dile a la persona cuáles no revisaste.",
      ...(corregidos.size > 0 && { yaCorregidos: [...corregidos] }),
    }),
  };
}

type Busqueda = {
  /** Lo que se buscó y no apareció. */
  buscado: string[];
  /** La pregunta no dice qué buscar: la ausencia queda sin comprobar. */
  sinTerminos: boolean;
  /** Los que la búsqueda no puede mirar. */
  sinTexto: string[];
  /** Los que por su nombre pueden ser y nadie ha podido leer. */
  porMirar: string[];
};
type Pasajes = { resultados?: { titulo: string; pagina: number | null; fragmento: string }[] };
type Ausencia = { documentos: readonly DocumentoConMetadatos[]; pregunta: string; otros: readonly string[]; ilegibles: readonly string[] };

/** En el nombre de un archivo las palabras cuentan aunque estén lejos. */
const EN_TODO_EL_NOMBRE = 50;

/**
 * Lo que Claude dice que no está, buscado por el servidor con las palabras de
 * la pregunta. Lo que mande Claude suma búsquedas y no las reemplaza. Si un
 * pasaje o el nombre de un documento las reúne, no se acepta: quizá sí está.
 */
async function comprobarAusencia({ documentos, pregunta, otros, ilegibles }: Ausencia): Promise<Busqueda | { error: string; pasajes?: unknown[] }> {
  const propios = documentos.filter((d) => !d.deHugo && !d.referencia);
  const expediente = expedienteBuscable(propios);
  const buscar = herramientaBuscarEnExpediente(expediente);
  const delServidor = terminosDeAusencia(pregunta);
  const terminos = [...delServidor, ...otros.map((texto) => ({ texto, palabras: texto.split(/\s+/).filter((p) => p.length >= 3) })).filter((t) => t.palabras.length > 0)];
  const sinTexto = new Set(expediente.sinTexto);
  const porNombre = propios.map((d) => d.nombre).filter((n) => terminos.some((t) => dondeReune(n.replace(/[_./-]+/g, " "), t.palabras, EN_TODO_EL_NOMBRE, mismoConcepto) >= 0));

  const halladas = await Promise.all(
    terminos.map(async (t) => {
      const { resultados = [] } = (await correr(buscar, { consulta: t.texto })) as Pasajes;
      return resultados.flatMap(({ titulo, pagina, fragmento }) => {
        const en = dondeReune(fragmento, t.palabras, undefined, mismoConcepto);
        return en < 0 ? [] : [{ buscado: t.texto, documento: titulo, pagina, fragmento: fragmento.slice(Math.max(0, en - 120), en + 240).trim() }];
      });
    }),
  );
  const pasajes = halladas.flat().filter((p, i, todos) => todos.findIndex((x) => x.fragmento === p.fragmento) === i);
  const legibles = porNombre.filter((n) => !sinTexto.has(n));
  if (pasajes.length > 0 || legibles.length > 0) {
    return {
      error: "El servidor buscó en el expediente lo que dices que no está y sí encontró algo. Léelo. Si no cumple lo que se pregunta, cítalo en `cita`. Si cumple, cambia la respuesta.",
      pasajes: [...legibles.slice(0, 5).map((documento) => ({ documento })), ...pasajes.slice(0, 5)],
    };
  }
  const porMirar = porNombre.filter((n) => sinTexto.has(n));
  const sinDecir = porMirar.filter((n) => !ilegibles.includes(n));
  if (sinDecir.length > 0) {
    return {
      error: `Por su nombre, esto puede ser lo que se pide y no tiene texto: ${sinDecir.join(", ")}. Ábrelo con leerDocumentoExpediente, que intenta leerlo. Si se deja leer, responde con lo que diga. Si no, pon su nombre en \`ilegibles\`: queda escrito que una persona lo mire.`,
    };
  }
  return { buscado: terminos.map((t) => t.texto), sinTerminos: delServidor.length === 0, sinTexto: expediente.sinTexto, porMirar };
}

const textoBusqueda = ({ buscado, sinTerminos, sinTexto, porMirar }: Busqueda) =>
  [
    sinTerminos && "No comprobado: la pregunta no trae palabras que digan qué buscar.",
    buscado.length > 0 && `Se buscó en el expediente ${buscado.map((b) => `«${b}»`).join(", ")} y no apareció.`,
    porMirar.length > 0 && `Falta que una persona mire ${porMirar.join(", ")}: por el nombre puede ser y no se pudo leer.`,
    sinTexto.length > 0 && `No se pudo buscar en ${sinTexto.length} ${sinTexto.length === 1 ? "documento" : "documentos"} sin texto legible.`,
  ].filter(Boolean).join(" ");

type Propuesta = { despues: ResultadoCorregible; comprobaciones: ResultadoComprobacion[] | null; pendientes: string[] };
type Problema = { donde: string; error: string; pasajes?: unknown[] };

/** Lo que las búsquedas no pudieron comprobar, para decírselo a la persona. */
function pendientesDe(busquedas: readonly { donde: string; busqueda: Busqueda }[]): string[] {
  const sinTerminos = busquedas.filter((b) => b.busqueda.sinTerminos).map((b) => b.donde);
  const porMirar = [...new Set(busquedas.flatMap((b) => b.busqueda.porMirar))];
  const sinTexto = [...new Set(busquedas.flatMap((b) => b.busqueda.sinTexto))].filter((d) => !porMirar.includes(d));
  return [
    ...(sinTerminos.length > 0 ? [`Quedó sin comprobar que falte lo de ${sinTerminos.join(", ")}: la pregunta no trae palabras que digan qué buscar.`] : []),
    ...(porMirar.length > 0 ? [`Una persona tiene que mirar ${porMirar.join(", ")}: por el nombre puede ser lo que se pide y no se pudo leer.`] : []),
    ...(sinTexto.length > 0 ? [`La búsqueda no pudo mirar estos documentos, porque no tienen texto legible: ${sinTexto.slice(0, 10).join(", ")}${sinTexto.length > 10 ? ` y ${sinTexto.length - 10} más` : ""}.`] : []),
  ];
}

const PREFIJO_JUICIO = "El veredicto es un juicio de Claude, no sale de una lista de comprobaciones.";

async function proponer(proyectoId: string, r: Resultado, entrada: Correccion): Promise<Propuesta | { error: string; problemas?: Problema[] }> {
  const { respuestas, juicio, ilegibles = [] } = entrada;
  if (r.comprobaciones.length > 0) {
    if (juicio) return { error: `${r.codigo} tiene comprobaciones: el veredicto lo calcula el código con tus \`respuestas\`. Quita \`juicio\`.` };
    return conLista(proyectoId, r, respuestas ?? [], ilegibles);
  }
  if (respuestas?.length) return { error: `${r.codigo} no tiene comprobaciones. Quita \`respuestas\` y usa \`juicio\`.` };
  if (!juicio) return { error: `${r.codigo} no tiene comprobaciones: falta \`juicio\`, con tu veredicto y las citas.` };
  return conJuicio(proyectoId, r, juicio, ilegibles);
}

async function conLista(proyectoId: string, r: Resultado, respuestas: NonNullable<Correccion["respuestas"]>, ilegibles: readonly string[]): Promise<Propuesta | { error: string; problemas?: Problema[] }> {
  const ids = r.comprobaciones.map((c) => c.id);
  const faltan = ids.filter((id) => !respuestas.some((x) => x.id === id));
  const sobran = respuestas.filter((x, i) => !ids.includes(x.id) || respuestas.findIndex((y) => y.id === x.id) !== i).map((x) => x.id);
  if (faltan.length > 0) return { error: `Faltan respuestas: ${faltan.join(", ")}. Responde todas las comprobaciones.` };
  if (sobran.length > 0) return { error: `Estas respuestas están repetidas o no son del requisito: ${sobran.join(", ")}.` };

  const conCita = respuestas.flatMap((x) => (x.cita ? [x.cita] : []));
  const { documentos, lecturas, citas, errores } = await lecturasDeCitas(proyectoId, conCita);
  const exacto = new Map(conCita.map((c, i) => [c, citas[i]]));
  const problemas: Problema[] = [];
  const soportes = new Set<string>();
  const busquedas: { donde: string; busqueda: Busqueda }[] = [];
  const comprobaciones: ResultadoComprobacion[] = [];
  for (const c of r.comprobaciones) {
    const x = respuestas.find((y) => y.id === c.id)!;
    const problema = (error: string, pasajes?: unknown[]) => problemas.push({ donde: c.id, error, ...(pasajes && { pasajes }) });
    if (x.respuesta === "no_aplica" && !c.condicion) { problema("Esta comprobación aplica siempre: responde «si» o «no»."); continue; }
    let prueba: string;
    if (x.cita) {
      const cita = exacto.get(x.cita)!;
      const malo = errores.find((e) => e.documento === cita.documento);
      const ubicada = malo ?? ubicarCita(cita.documento, cita.fragmento, lecturas);
      if ("error" in ubicada) { problema(ubicada.error); continue; }
      prueba = `${cita.documento}${ubicada.pagina ? `, página ${ubicada.pagina}` : ""}: «${ubicada.fragmento}»`;
      soportes.add(cita.documento);
    } else if (x.respuesta === "si") { problema("Un «si» necesita `cita`, con la frase del documento que lo muestra."); continue; }
    else {
      const busqueda = await comprobarAusencia({
        documentos, ilegibles, otros: x.buscado ?? [],
        // Para decir que no aplica hay que buscar lo que la haría aplicar.
        pregunta: x.respuesta === "no_aplica" ? c.condicion! : c.pregunta,
      });
      if ("error" in busqueda) { problema(busqueda.error, busqueda.pasajes); continue; }
      busquedas.push({ donde: c.id, busqueda });
      prueba = textoBusqueda(busqueda);
    }
    comprobaciones.push({ id: c.id, pregunta: c.pregunta, fuente: c.fuente, condicion: c.condicion, respuesta: x.respuesta, evidencia: `${x.explicacion} ${prueba}`, votos: null });
  }
  if (problemas.length > 0) return { error: "Hay respuestas sin comprobar. No se guardó nada. Corrígelas y vuelve a entregar todas.", problemas };
  return {
    comprobaciones,
    pendientes: pendientesDe(busquedas),
    despues: {
      veredicto: veredictoPorComprobaciones(comprobaciones),
      justificacion: justificacionPorComprobaciones(comprobaciones),
      accionRequerida: accionPorComprobaciones(comprobaciones.filter((c) => c.respuesta === "no")),
      documentosSoporte: [...soportes],
      comprobaciones,
    },
  };
}

async function conJuicio(proyectoId: string, r: Resultado, juicio: NonNullable<Correccion["juicio"]>, ilegibles: readonly string[]): Promise<Propuesta | { error: string; problemas?: Problema[] }> {
  const { veredicto, justificacion, falta, citas: pedidas = [], buscado } = juicio;
  const incompleto = veredicto === "parcial" || veredicto === "no_cumple";
  if (incompleto && !falta) return { error: "Di en `falta` qué tiene que aportar el equipo." };
  const { lecturas, citas, errores, documentos } = await lecturasDeCitas(proyectoId, pedidas);
  if (errores.length > 0) return { error: "Hay citas que no sirven de soporte. No se guardó nada.", problemas: errores.map((e) => ({ donde: e.documento, error: e.error })) };
  let busqueda: Busqueda | null = null;
  if (pedidas.length === 0 && veredicto === "no_cumple") {
    const pregunta = terminosDeAusencia(r.nombre).length > 0 ? r.nombre : r.requisito.descripcion;
    const hallado = await comprobarAusencia({ documentos, pregunta, otros: buscado ?? [], ilegibles });
    if ("error" in hallado) return { error: hallado.error, problemas: hallado.pasajes ? [{ donde: r.codigo, error: "Pasajes encontrados", pasajes: hallado.pasajes }] : undefined };
    busqueda = hallado;
  } else if (pedidas.length === 0) return { error: `Un veredicto «${NOMBRE_VEREDICTO[veredicto]}» necesita al menos una cita.` };
  const soportes = cotejarSoportes(veredicto, citas, lecturas);
  if ("error" in soportes) return { error: soportes.error! };
  return {
    comprobaciones: null,
    pendientes: busqueda ? pendientesDe([{ donde: r.codigo, busqueda }]) : [],
    despues: {
      veredicto,
      justificacion: [PREFIJO_JUICIO, justificacion, ...soportes.referencias, ...(busqueda ? [textoBusqueda(busqueda)] : [])].join("\n"),
      accionRequerida: incompleto ? falta! : null,
      documentosSoporte: soportes.documentos,
    },
  };
}

const RESPUESTA: Record<RespuestaComprobacion, string> = { si: "sí", no: "no", no_aplica: "no aplica" };

/** En qué difieren Claude y lo que hay hoy. */
function comparar(r: Resultado, { despues, comprobaciones }: Propuesta) {
  const distintas = (comprobaciones ?? []).flatMap((c) => {
    const hoy = r.comprobaciones.find((x) => x.id === c.id)!;
    return hoy.respuesta === c.respuesta ? [] : [{ id: c.id, pregunta: c.pregunta, hoy: RESPUESTA[hoy.respuesta], evidenciaDeHoy: hoy.evidencia, tuya: RESPUESTA[c.respuesta], evidenciaTuya: c.evidencia }];
  });
  return {
    coincide: despues.veredicto === r.veredicto && distintas.length === 0,
    hoy: { veredicto: NOMBRE_VEREDICTO[r.veredicto], justificacion: r.justificacion, soportes: r.documentosSoporte },
    tuyo: { veredicto: NOMBRE_VEREDICTO[despues.veredicto], deDondeSale: comprobaciones ? "Lo calculó el código con tus respuestas." : PREFIJO_JUICIO },
    ...(comprobaciones && { respuestasDistintas: distintas }),
  };
}

/** Compara la lectura de Claude con la evaluación en revisión y, si la persona lo pide, la corrige. */
export async function corregirRequisito(proyectoId: string, entrada: Correccion, usuarioId: string) {
  const releer = `pide leerGuiaRevision con pieza evaluacion y codigo ${entrada.codigo}`;
  const { comprobante, ...contenido } = entrada;
  const entrega = ["corregirRequisito", contenido];
  if (comprobante) {
    const previa = await entregaGuardada({ proyectoId, usuarioId, entrega });
    if (previa === "ya_estaba") return { guardado: true, aviso: YA_ESTABA };
    if (previa === "deshecho") return motivoSinGuardar(previa, releer);
  }
  const evaluacion = await evaluacionCorregible(proyectoId);
  if (!("resultados" in evaluacion)) return evaluacion;
  const r = evaluacion.resultados.find((x) => x.codigo.toLowerCase() === entrada.codigo.toLowerCase());
  if (!r) return { error: `El requisito ${entrada.codigo} no está en la última evaluación de este proyecto.` };
  if (entrada.version !== versionDe(evaluacion.id, r)) return versionVieja(releer);

  const propuesta = await proponer(proyectoId, r, contenido);
  if ("error" in propuesta) return propuesta;
  const comparacion = comparar(r, propuesta);
  const noComprobado = [
    "El código comprobó que cada cita está en su documento, no que signifique lo que dice tu respuesta.",
    ...propuesta.pendientes,
  ];
  if (comparacion.coincide) return { guardado: false, ...comparacion, noComprobado, sigue: "Coinciden: no hay nada que corregir y no se guardó nada." };
  // No es un secreto: solo asegura que se guarde lo mismo que se comparó, y frente a lo que Hugo tenía.
  const vigente = huellaTexto(JSON.stringify([usuarioId, proyectoId, contenido, r.veredicto, r.justificacion, r.comprobaciones, propuesta.despues]));
  if (comprobante !== vigente) {
    return {
      guardado: false, ...(comprobante && { error: "El `comprobante` no es de esta comparación: cambió la entrega, el expediente o lo que hay guardado. No se guardó nada." }),
      ...comparacion, noComprobado, comprobante: vigente,
      sigue: "No se guardó nada. Muéstrale a la persona la diferencia y lo que no se comprobó. Si quiere dejar la tuya, repite la misma entrega con este `comprobante`.",
    };
  }

  const antes: ResultadoCorregible = {
    veredicto: r.veredicto, justificacion: r.justificacion, accionRequerida: r.accionRequerida, documentosSoporte: r.documentosSoporte,
    ...(propuesta.comprobaciones && { comprobaciones: r.comprobaciones }),
  };
  if (mismoValor(antes, propuesta.despues)) return { guardado: false, ...comparacion, sigue: "Ya está así. No se guardó nada." };
  const edicion: EdicionFase = { tipo: "requisito", evaluacionId: evaluacion.id, codigo: r.codigo, nombre: r.nombre, antes, despues: propuesta.despues };
  const { resultado, chat } = await guardarCambio({
    proyectoId, usuarioId, fase: "estructuracion", pieza: `evaluacion:${evaluacion.id}`, chat: `${PREFIJO_CHAT_CLAUDE}Evaluación del expediente`, entrega,
    equipo: `Corregí desde Claude el requisito ${r.codigo}, ${r.nombre}.`,
    hugo: notaDeClaude(
      `El requisito ${r.codigo} pasó de ${NOMBRE_VEREDICTO[r.veredicto]} a ${NOMBRE_VEREDICTO[propuesta.despues.veredicto]}. ${comparacion.tuyo.deDondeSale}`,
      propuesta.despues.justificacion,
      ...propuesta.pendientes,
      "El resumen, los riesgos y la carta de la evaluación son de antes de este cambio.",
    ),
    edicion: [edicion],
  });
  if (resultado !== "guardado" && resultado !== "ya_estaba") return motivoSinGuardar(resultado, releer);
  return {
    guardado: true, ...(resultado === "ya_estaba" && { aviso: YA_ESTABA }), ...comparacion, noComprobado, chat, deshacer: DESHACER,
    sigue: "El resumen, los riesgos y la carta para pedir soportes son de antes de este cambio. La evaluación sigue en revisión: la aprueba una persona en la app.",
  };
}
