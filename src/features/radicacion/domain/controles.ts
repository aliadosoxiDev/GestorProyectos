import { municipiosDelProyecto, territoriosDe } from "@/features/catalogos/territorios";
import type {
  Cronograma,
  EmisorObservacion,
  EstadoEvaluacion,
  EtapaRequisito,
  VerificacionRequisito,
  EstadoFormulacion,
  FaseProyecto,
  FilaPresupuesto,
  LineaInversion,
  Modalidad,
  OpcionVinculacion,
  Presupuesto,
  TerritorioProyecto,
} from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { revisarElegibilidad } from "@/features/elegibilidad/domain/elegibilidad";
import { dictamenFavorable, dictamenVigente, formulacionEnProceso, PEDIDO_OBSERVACIONES_DOCUMENTO } from "@/features/formulacion/domain/estados";
import { alertasPresupuesto } from "@/features/presupuesto/domain/alertas";
import { revisarCoherencia, type ProductoDnp } from "@/features/mga/domain/coherencia";
import { citaVigente, municipiosSustentados, type DocumentoMga } from "@/features/mga/domain/evidencia";
import { datosDelModelo } from "@/features/mga/domain/operaciones";
import { coberturaOxiR } from "./cobertura-oxi-r";
import { analizarProyecto } from "@/features/evaluacion-economica/domain/analisis";
import type { Parametros } from "@/features/evaluacion-economica/domain/flujo";
import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import { NOMBRE_EMISOR, observacionesPendientes } from "./observaciones";
import { formatoDiaCorto } from "@/lib/formato";
import { primeraEtapa } from "@/features/catalogos/exigencia-requisitos";
import { PEDIDO_ESTIMADOS } from "@/features/presupuesto/domain/estimados";

/**
 * Lo que se comprueba antes de declarar un proyecto listo para radicar. Lo
 * decide el código con lo que ya está guardado: ningún control llama al
 * modelo. Cada fase del plan del modelo MGA suma controles
 * (`docs/planes/2026-12-modelo-central-mga.md`, Control de radicación).
 */

export type CodigoControl =
  | "elegibilidad"
  | "documento_tecnico"
  | "requisitos"
  | "presupuesto"
  | "modelo_mga"
  | "datos_respaldados"
  | "afectaciones"
  | "evaluacion"
  | "observaciones";

/** Quién puede destrabar el control cuando no cumple. Lo declara cada control en vez de deducirlo del texto. */
export type QuienResuelve = "persona" | "hugo" | "claude_o_hugo" | "esperar";

export type ControlRadicacion = {
  codigo: CodigoControl;
  titulo: string;
  cumple: boolean;
  /** Qué falta, dicho para el equipo, o cómo quedó si cumple. */
  detalle: string;
  /** Si no cumple: quién lo resuelve y con qué (la herramienta de Hugo o el botón de la persona). */
  resuelve?: string;
  /** Quién puede dar el paso cuando no cumple: persona en la app, Hugo, Claude o Hugo, o esperar a que Hugo termine. */
  quien?: QuienResuelve;
  /** Si no cumple y Hugo puede ayudar: lo que se le pide en el hilo con **Pedirle a Hugo**. */
  pedido?: string;
  /** Se muestra pero no impide declararlo listo. */
  aviso?: boolean;
  /**
   * Si no cumple, la etapa en que se resuelve cuando es posterior a la del
   * control: un certificado que firma la entidad se pide al final.
   */
  desde?: EtapaRequisito;
  /** Solo en el de requisitos: los que admiten una excepción interna y las que ya hay. */
  excepciones?: { candidatos: { requisitoId: string; codigo: string; nombre: string }[]; vigentes: { id: string; codigo: string; nombre: string; motivo: string }[] };
};

/** Un requisito obligatorio que la última evaluación dejó en `no_cumple`. */
export type RequisitoIncumplido = {
  requisitoId: string;
  codigo: string;
  nombre: string;
  exigibleDesde: EtapaRequisito;
  verificaCon: VerificacionRequisito;
  responsable: string | null;
  exceptuable: boolean;
  /** La excepción interna vigente, si la tiene. */
  excepcion: { id: string; motivo: string } | null;
};

type Falta = Omit<ControlRadicacion, "codigo" | "titulo" | "cumple">;

/** Una excepción solo vale si el requisito la admite: lo obligatorio por la norma no se exceptúa. */
const exceptuado = (r: RequisitoIncumplido) => r.exceptuable && r.excepcion !== null;

export type InsumosRadicacion = {
  proyecto: {
    modalidad: Modalidad | null;
    opcion: OpcionVinculacion | null;
    fase: FaseProyecto | null;
    lineaInversion: LineaInversion | null;
    tipologia: string | null;
    departamento: string | null;
    municipios: string[];
    otrosTerritorios?: TerritorioProyecto[];
  };
  /** La formulación más reciente, o null si nunca se redactó. */
  formulacion: {
    estado: EstadoFormulacion;
    edicionesDocumento: number;
    pdfDeEdicion: number;
    validacion: { edicion?: number; pasa: boolean } | null;
  } | null;
  /** La evaluación más reciente, con los requisitos obligatorios que no cumplen. Null si no hay. */
  evaluacion: { estado: EstadoEvaluacion; obligatoriosIncumplidos: RequisitoIncumplido[] } | null;
  /** La fila del presupuesto, o null si nadie lo ha armado. */
  presupuesto: { estado: FilaPresupuesto["estado"]; presupuesto: Presupuesto | null; cronograma: Cronograma | null } | null;
  /** `costoEstimado.rango` de la idea aprobada. */
  costoEstimado: string | null;
  /** El modelo MGA vigente, o null si no se ha armado. */
  soportes?: DocumentoMga[];
  modelo: ModeloMga | null;
  /** Los productos del catálogo del DNP con los códigos que usa el modelo. */
  catalogoDnp: ReadonlyMap<string, ProductoDnp>;
  /** Los parámetros del DNP cargados. Sin ninguno, la evaluación económica se muestra y no se exige. */
  parametrosEvaluacion?: Parametros[];
  /** Las observaciones de la ART o del ministerio después de radicar. Sin ellas, el control no aparece. */
  observaciones?: { emisor: EmisorObservacion; plazo: string | null; respondidaEn: Date | null }[];
};

export type RevisionRadicacion = { controles: ControlRadicacion[]; bloqueos: ControlRadicacion[] };

/** Los controles y los que bloquean. Sin bloqueos, una persona puede declararlo listo. */
export function revisarRadicacion(insumos: InsumosRadicacion): RevisionRadicacion {
  const controles = [
    controlElegibilidad(insumos),
    controlDocumento(insumos),
    controlRequisitos(insumos),
    controlPresupuesto(insumos),
    controlModelo(insumos),
    controlDatos(insumos),
    ...(insumos.proyecto.modalidad === "oxi_reconstruccion" ? [controlAfectaciones(insumos)] : []),
    controlEvaluacion(insumos),
    ...(insumos.observaciones?.length ? [controlObservaciones(insumos.observaciones)] : []),
  ];
  return { controles, bloqueos: controles.filter((c) => !c.cumple && !c.aviso) };
}

/** Motivo para no declararlo listo, en una línea, o null si pasa todos los controles. */
export function motivoParaNoDeclararListo({ bloqueos }: RevisionRadicacion): string | null {
  if (bloqueos.length === 0) return null;
  return `No pasa ${bloqueos.length === 1 ? "un control" : `${bloqueos.length} controles`} de radicación. ${bloqueos.map((b) => b.detalle).join(" ")}`;
}

function controlDocumento({ formulacion }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Documento técnico aprobado con dictamen favorable";
  const no = (falta: Falta): ControlRadicacion => ({ codigo: "documento_tecnico", titulo, cumple: false, ...falta });
  if (!formulacion) {
    return no({ detalle: "Hugo no ha redactado el documento técnico.", resuelve: "Hugo en Formulación, con redactarDocumento.", quien: "hugo", pedido: "Redacta el documento técnico." });
  }
  if (formulacionEnProceso(formulacion.estado)) return no({ detalle: "Hugo está redactando o validando el documento técnico.", resuelve: "Esperar a que termine.", quien: "esperar" });
  if (formulacion.estado === "fallida") {
    return no({ detalle: "La última redacción del documento técnico falló.", resuelve: "Hugo en Formulación, con redactarDocumento.", quien: "hugo", pedido: "Vuelve a redactar el documento técnico." });
  }
  // El dictamen se revisa aparte de la aprobación: los documentos aprobados antes de exigirlo pudieron pasar sin él.
  if (!dictamenVigente(formulacion) || formulacion.pdfDeEdicion !== formulacion.edicionesDocumento) {
    return no({
      detalle: "El documento técnico vigente no tiene dictamen ni PDF de su última edición.",
      resuelve: "Una persona solicita la validación desde el documento técnico.",
      quien: "persona",
    });
  }
  if (!dictamenFavorable(formulacion)) {
    return no({
      detalle: "El validador dejó observaciones graves en el documento técnico.",
      resuelve: "Hugo en Formulación, con editarCapitulo en los capítulos observados.",
      quien: "claude_o_hugo",
      pedido: PEDIDO_OBSERVACIONES_DOCUMENTO,
    });
  }
  if (formulacion.estado !== "aprobada") {
    return no({ detalle: "Falta que una persona apruebe el documento técnico.", resuelve: "Una persona, con Aprobar documento en el chat de Formulación.", quien: "persona" });
  }
  return { codigo: "documento_tecnico", titulo, cumple: true, detalle: "Aprobado, con el dictamen favorable de su última edición." };
}

function controlRequisitos({ evaluacion }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Revisión de requisitos aprobada sin obligatorios incumplidos";
  const no = (falta: Falta): ControlRadicacion => ({ codigo: "requisitos", titulo, cumple: false, ...falta });
  if (!evaluacion) {
    return no({
      detalle: "El expediente no tiene una revisión de requisitos.",
      resuelve: "Hugo en Estructuración, con evaluarExpediente.",
      quien: "hugo",
      pedido: "Evalúa el expediente contra los requisitos.",
    });
  }
  if (evaluacion.estado === "pendiente" || evaluacion.estado === "en_curso") {
    return no({ detalle: "Hugo está evaluando el expediente contra los requisitos.", resuelve: "Esperar a que termine.", quien: "esperar" });
  }
  if (evaluacion.estado === "fallida") {
    return no({
      detalle: "La última revisión de requisitos falló.",
      resuelve: "Hugo en Estructuración, con evaluarExpediente.",
      quien: "hugo",
      pedido: "Vuelve a evaluar el expediente contra los requisitos.",
    });
  }
  if (evaluacion.estado === "rechazada") {
    return no({
      detalle: "La última revisión de requisitos se rechazó. Hay que ajustar el expediente y volver a evaluarlo.",
      resuelve: "El equipo ajusta el expediente y Hugo vuelve a evaluarlo en Estructuración, con evaluarExpediente.",
      quien: "persona",
      pedido: "¿Qué debo ajustar en el expediente antes de volver a evaluarlo?",
    });
  }
  const incumplidos = evaluacion.obligatoriosIncumplidos;
  const bloquean = incumplidos.filter((r) => !exceptuado(r));
  const excepciones = {
    candidatos: bloquean.filter((r) => r.exceptuable).map(({ requisitoId, codigo, nombre }) => ({ requisitoId, codigo, nombre })),
    vigentes: incumplidos.flatMap((r) => (exceptuado(r) && r.excepcion ? [{ id: r.excepcion.id, codigo: r.codigo, nombre: r.nombre, motivo: r.excepcion.motivo }] : [])),
  };
  const conExcepcion =
    excepciones.vigentes.length > 0
      ? ` Con excepción interna: ${excepciones.vigentes.map((e) => `${e.codigo} (${e.motivo})`).join(", ")}.`
      : "";
  const n = bloquean.length;
  if (n > 0) {
    const lista = bloquean.slice(0, 3).map((r) => `${r.codigo} ${r.nombre}`).join(", ");
    const deTerceros = bloquean.filter((r) => r.verificaCon === "tercero");
    const quienes = [...new Set(deTerceros.map((r) => r.responsable).filter((x): x is string => Boolean(x)))];
    const delEquipo = bloquean.filter((r) => r.verificaCon !== "tercero");
    const resuelve = [
      deTerceros.length > 0
        ? `${deTerceros.map((r) => r.codigo).join(", ")} ${deTerceros.length === 1 ? "lo expide" : "los expiden"} ${quienes.length > 0 ? quienes.slice(0, 3).join(", ") : "un tercero"}: el equipo ${deTerceros.length === 1 ? "lo pide y lo sube" : "los pide y los sube"} al expediente.`
        : "",
      delEquipo.length > 0
        ? "El equipo sube los soportes que faltan o Hugo los produce. Si el evaluador leyó mal uno, Hugo lo corrige en Estructuración con corregirRequisito."
        : "",
      excepciones.candidatos.length > 0 ? `${excepciones.candidatos.map((c) => c.codigo).join(", ")} admite una excepción interna justificada.` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return no({
      detalle: `${n === 1 ? "Un requisito obligatorio no cumple" : `${n} requisitos obligatorios no cumplen`}: ${lista}${n > 3 ? " y otros" : ""}.${conExcepcion}`,
      resuelve,
      quien: "persona",
      pedido: `¿Qué falta para que ${n === 1 ? "cumpla el requisito obligatorio" : "cumplan los requisitos obligatorios"} ${lista}${n > 3 ? " y los demás" : ""}, y quién debe conseguirlo?`,
      desde: primeraEtapa(bloquean.map((r) => r.exigibleDesde)) ?? undefined,
      excepciones,
    });
  }
  if (evaluacion.estado !== "aprobada") {
    return no({ detalle: "La última revisión de requisitos no está aprobada.", resuelve: "Una persona, con Aprobar en el chat de Estructuración.", quien: "persona", excepciones });
  }
  return {
    codigo: "requisitos",
    titulo,
    cumple: true,
    detalle: `Aprobada, y todos los obligatorios cumplen o no aplican.${conExcepcion}`,
    excepciones,
  };
}

function controlPresupuesto({ presupuesto: fila, proyecto, costoEstimado }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Presupuesto y cronograma sin pendientes graves";
  const no = (falta: Falta): ControlRadicacion => ({ codigo: "presupuesto", titulo, cumple: false, ...falta });
  if (fila?.estado === "armando") return no({ detalle: "Hugo está armando el presupuesto.", resuelve: "Esperar a que termine.", quien: "esperar" });
  if (!fila?.presupuesto) {
    return no({
      detalle: "El proyecto no tiene presupuesto.",
      resuelve: "Hugo en Estructuración, con armarPresupuesto.",
      quien: "claude_o_hugo",
      pedido: "Arma el presupuesto y el cronograma con el expediente.",
    });
  }
  const altas = alertasPresupuesto({
    presupuesto: fila.presupuesto,
    cronograma: fila.cronograma,
    opcion: proyecto.opcion,
    fase: proyecto.fase,
    tipologia: proyecto.tipologia,
    costoEstimado,
  }).filter((a) => a.severidad === "alta");
  if (altas.length > 0) {
    const n = altas.length;
    const soloEstimados = altas.every((a) => a.codigo === "cifras_estimadas");
    return no({
      detalle: `El presupuesto tiene ${n === 1 ? "un pendiente grave" : `${n} pendientes graves`}. ${altas[0].mensaje}${n > 1 ? " Revisa los demás en el presupuesto." : ""}`,
      resuelve: soloEstimados
        ? "Una persona confirma o cambia en la tabla del presupuesto las cifras que estimó Hugo."
        : "El equipo corrige las cifras en la tabla del presupuesto. Hugo en Estructuración explica cada pendiente y llena los vacíos con estimarCifras si el equipo se lo pide.",
      quien: soloEstimados ? "persona" : "claude_o_hugo",
      pedido: soloEstimados
        ? PEDIDO_ESTIMADOS
        : "Explícame los pendientes graves del presupuesto y cómo resolver cada uno.",
    });
  }
  return { codigo: "presupuesto", titulo, cumple: true, detalle: "Sin cifras faltantes ni reglas de los anexos incumplidas." };
}

function controlElegibilidad({ proyecto, modelo, soportes }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Elegible en el régimen por territorio y línea de inversión";
  const sustentados = modelo ? municipiosSustentados(modelo, soportes ?? [], municipiosDelProyecto(proyecto)) : [];
  const { reglas } = revisarElegibilidad({ ...proyecto, municipiosSustentados: sustentados });
  const fallan = reglas.filter((r) => r.veredicto === "no_cumple" || r.veredicto === "sin_datos");
  if (fallan.length > 0) {
    return {
      codigo: "elegibilidad",
      titulo,
      cumple: false,
      detalle: fallan.map((r) => r.detalle).join(" "),
      resuelve: "Una persona corrige la modalidad, la opción, la línea o el territorio en la ficha del proyecto.",
      quien: "persona",
    };
  }
  const porSustentar = reglas.filter((r) => r.veredicto === "por_confirmar");
  // En Reconstrucción el territorio es la razón de ser del régimen: sin soporte no se da por cumplido.
  if (proyecto.modalidad === "oxi_reconstruccion" && porSustentar.length > 0) {
    const sinMunicipios = territoriosDe(proyecto).some((t) => t.municipios.length === 0);
    return {
      codigo: "elegibilidad",
      titulo,
      cumple: false,
      detalle: porSustentar.map((r) => r.detalle).join(" "),
      resuelve: `${sinMunicipios ? "Una persona elige los municipios en la ficha del proyecto. Luego el" : "El"} equipo adjunta el reporte de la UNGRD o la certificación de la entidad territorial en Afectaciones, en la carpeta MGA.`,
      quien: "persona",
      desde: "estructuracion",
    };
  }
  return {
    codigo: "elegibilidad",
    titulo,
    cumple: true,
    detalle:
      porSustentar.length === 0
        ? proyecto.modalidad === "oxi_reconstruccion"
          ? "La línea es admitida y los municipios tienen soporte de la afectación."
          : "La línea es admitida y el territorio es ZOMAC o PDET."
        : `Cumple lo que el gestor puede comprobar. Queda por sustentar: ${porSustentar.map((r) => r.detalle).join(" ")}`,
  };
}

function controlModelo({ modelo, proyecto, presupuesto, catalogoDnp }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Modelo MGA coherente";
  if (!modelo) {
    return {
      codigo: "modelo_mga",
      titulo,
      cumple: false,
      detalle: "El proyecto no tiene modelo MGA.",
      resuelve: "Una persona, con Armar el modelo en la carpeta MGA.",
      quien: "persona",
    };
  }
  const altas = revisarCoherencia(modelo, { municipios: municipiosDelProyecto(proyecto), linea: proyecto.lineaInversion, presupuesto: presupuesto?.presupuesto ?? null, catalogo: catalogoDnp }).filter(
    (o) => o.severidad === "alta",
  );
  if (altas.length > 0) {
    const n = altas.length;
    return {
      codigo: "modelo_mga",
      titulo,
      cumple: false,
      detalle: `El modelo tiene ${n === 1 ? "una observación grave" : `${n} observaciones graves`}. ${altas[0].detalle}${n > 1 ? " Revisa las demás en el modelo." : ""}`,
      resuelve: "El equipo en la carpeta MGA, o Hugo con cambiarModeloMga.",
      quien: "claude_o_hugo",
      pedido: PEDIDO_COHERENCIA,
    };
  }
  return {
    codigo: "modelo_mga",
    titulo,
    cumple: true,
    detalle: "Cada causa tiene su objetivo, cada objetivo su producto, los códigos existen en el catálogo del DNP y la población no se contradice.",
  };
}

/** Lo que se le pide a Hugo cuando el modelo tiene observaciones graves. */
export const PEDIDO_COHERENCIA = "Resuelve las observaciones graves de coherencia del modelo MGA y cuéntame qué cambiaste.";

/** Lo que se le pide a Hugo cuando faltan cifras del modelo o su respaldo. */
export const PEDIDO_RESPALDO = "Busca en el expediente las cifras del modelo MGA que faltan o no tienen respaldo y fíjalas con su cita. Dime cuáles no encontraste.";

/**
 * Las cifras clave del modelo (magnitud del problema, población afectada y
 * objetivo, beneficiarios de cada sitio y meta de cada indicador) tienen
 * valor y respaldo: con fuente o confirmadas por el equipo. Lo que propuso
 * Hugo sin cita no alcanza para radicar.
 */
function controlDatos({ modelo, soportes }: InsumosRadicacion): ControlRadicacion {
  const titulo = "Cifras clave del modelo con respaldo";
  if (!modelo) return { codigo: "datos_respaldados", titulo, cumple: false, detalle: "Sin modelo MGA no hay cifras que revisar.", resuelve: "Armar el modelo primero.", quien: "persona" };
  const datos = datosDelModelo(modelo).filter((d) => d.clave);
  const faltan = datos.filter((d) => d.dato.valor === null);
  const sinRespaldo = datos.filter((d) => d.dato.valor !== null && d.dato.respaldo.tipo === "sin_respaldo");
  const vencidos = datos.filter(({ dato: { respaldo } }) => soportes && respaldo.tipo !== "sin_respaldo" && respaldo.cita && !citaVigente(respaldo.cita, soportes));
  if (!vencidos.length && faltan.length === 0 && sinRespaldo.length === 0) {
    return { codigo: "datos_respaldados", titulo, cumple: true, detalle: `Las ${datos.length} cifras clave tienen fuente o las confirmó el equipo.` };
  }
  const lista = (ds: typeof datos) => `${ds.slice(0, 3).map((d) => d.nombre).join(", ")}${ds.length > 3 ? ` y ${ds.length - 3} más` : ""}`;
  const partes = [
    faltan.length > 0 ? `${faltan.length === 1 ? "Falta" : "Faltan"} ${lista(faltan)}.` : "",
    vencidos.length ? `Respaldo por revisar: ${lista(vencidos)}.` : "",
    sinRespaldo.length > 0 ? `Sin respaldo: ${lista(sinRespaldo)}.` : "",
  ].filter(Boolean);
  return {
    codigo: "datos_respaldados",
    titulo,
    cumple: false,
    detalle: partes.join(" "),
    resuelve: "El equipo con Confirmar o Buscar respaldo en la carpeta MGA, o Hugo con fijarDatoModelo citando el expediente.",
    quien: "claude_o_hugo",
    pedido: PEDIDO_RESPALDO,
  };
}

/** Lo que se le pide a Hugo cuando la evaluación o la financiación no están completas. */
export const PEDIDO_EVALUACION = "Revisa la evaluación económica y las fuentes de financiación del modelo MGA: qué falta para calcularla, qué supuestos no tienen respaldo y si las fuentes suman el total. Resuelve lo que puedas con el expediente y dime qué debe decidir el equipo.";

/**
 * Las fuentes de financiación suman el valor total del proyecto y la
 * evaluación económica está calculada con sus supuestos respaldados (fase 7
 * del plan del modelo MGA). Mientras no haya parámetros del DNP cargados, la
 * evaluación no se exige: el control solo bloquea por las fuentes.
 */
function controlEvaluacion({ modelo, presupuesto, parametrosEvaluacion }: InsumosRadicacion): ControlRadicacion {
  const codigo = "evaluacion";
  const titulo = "Evaluación económica y fuentes de financiación";
  const resuelve = "El equipo en Evaluación y Programación, en la carpeta MGA, o Hugo con cambiarModeloMga y fijarDatoModelo.";
  if (!modelo) return { codigo, titulo, cumple: false, detalle: "Sin modelo MGA no hay evaluación ni fuentes.", resuelve: "Armar el modelo primero.", quien: "persona" };
  const disponibles = parametrosEvaluacion ?? [];
  const { resultado, financiacion: f } = analizarProyecto({ modelo, presupuesto: presupuesto?.presupuesto ?? null, cronograma: presupuesto?.cronograma ?? null, disponibles });

  const problemas: string[] = [];
  if (f.total !== null) {
    if (modelo.programacion.fuentes.length === 0) problemas.push("Faltan las fuentes de financiación.");
    else if (f.sinValor > 0) problemas.push(`${f.sinValor === 1 ? "Una fuente no dice" : `${f.sinValor} fuentes no dicen`} cuánto aporta.`);
    else if (!f.cuadra) problemas.push(`Las fuentes suman ${pesos(f.suma)} y el proyecto vale ${pesos(f.total)}.`);
  }
  const exigida = disponibles.some((p) => !p.piloto);
  if (exigida && disponibles.find((p) => p.codigo === modelo.evaluacion.parametros)?.piloto) problemas.push("Elige parámetros validados fuera del piloto.");
  if (exigida && resultado.estado === "incompleta") problemas.push(`La evaluación no se calcula: falta ${resultado.faltan.slice(0, 3).join(", ")}${resultado.faltan.length > 3 ? " y más" : ""}.`);
  if (exigida && resultado.estado === "calculada" && resultado.sinRespaldo.length > 0) {
    const n = resultado.sinRespaldo.length;
    problemas.push(`Supuestos sin respaldo: ${resultado.sinRespaldo.slice(0, 3).join(", ")}${n > 3 ? ` y ${n - 3} más` : ""}.`);
  }
  if (problemas.length > 0) return { codigo, titulo, cumple: false, detalle: problemas.join(" "), resuelve, quien: "claude_o_hugo", pedido: PEDIDO_EVALUACION };

  const fuentes = f.total === null ? "" : "Las fuentes suman el valor total. ";
  if (!exigida) {
    return {
      codigo,
      titulo,
      cumple: false,
      aviso: true,
      detalle: disponibles.length ? `${fuentes}Evaluación piloto pendiente de contraste con la MGA Web. No bloquea la radicación.` : `${fuentes}La evaluación económica no se exige mientras no haya parámetros del DNP cargados con su fuente.`,
    };
  }
  if (resultado.estado !== "calculada") return { codigo, titulo, cumple: false, detalle: "La evaluación no se calcula.", resuelve, quien: "claude_o_hugo" };
  const i = resultado.indicadores;
  const indicadores =
    resultado.metodo === "costo_beneficio"
      ? `valor presente neto ${pesos(i.vpn!)}${i.tir === null ? "" : `, tasa interna de retorno ${porcentaje(i.tir)}`}`
      : `costo anual equivalente ${pesos(i.cae)}${i.costoPorBeneficiario === null ? "" : `, ${pesos(i.costoPorBeneficiario)} por beneficiario`}`;
  return { codigo, titulo, cumple: true, detalle: `${fuentes}Evaluación calculada con ${resultado.parametros.codigo} y sus supuestos respaldados: ${indicadores}.` };
}

function controlAfectaciones({ modelo, presupuesto, soportes }: InsumosRadicacion): ControlRadicacion {
  const codigo = "afectaciones";
  const titulo = "Afectaciones acreditadas y presupuesto distribuido por sitio";
  const resuelve = "El equipo acredita los daños y distribuye cada partida en Afectaciones, en la carpeta MGA.";
  if (!modelo || !presupuesto?.presupuesto) return { codigo, titulo, cumple: false, detalle: "Falta el modelo o el presupuesto para revisar afectaciones.", resuelve, quien: "persona" };
  const { sinAcreditar, partidas } = coberturaOxiR(modelo, presupuesto.presupuesto, soportes ?? []);
  const pendientes = partidas.filter(p => !p.completa);
  const detalle = [
    sinAcreditar.length ? `Sin acreditación vigente: ${sinAcreditar.join(", ")}.` : "",
    pendientes.length ? `Revisa la distribución de ${pendientes.map(p => p.concepto).join(", ")}.` : "",
    !partidas.length ? "Faltan partidas para distribuir." : "",
  ].filter(Boolean).join(" ");
  return { codigo, titulo, cumple: !detalle, detalle: detalle || "Todos los sitios intervenidos tienen respaldo vigente y las partidas están distribuidas.", resuelve, quien: !detalle ? undefined : "persona" };
}

/**
 * Un proyecto devuelto con observaciones no se vuelve a declarar listo
 * mientras alguna siga sin respuesta.
 */
function controlObservaciones(observaciones: NonNullable<InsumosRadicacion["observaciones"]>): ControlRadicacion {
  const codigo = "observaciones";
  const titulo = "Observaciones de la radicación respondidas";
  const pendientes = observacionesPendientes(observaciones);
  if (pendientes.length === 0) {
    return { codigo, titulo, cumple: true, detalle: `${observaciones.length === 1 ? "La observación tiene" : `Las ${observaciones.length} observaciones tienen`} respuesta.` };
  }
  const n = pendientes.length;
  const deQuien = [...new Set(pendientes.map((o) => NOMBRE_EMISOR[o.emisor]))].join(", ");
  const plazo = pendientes[0].plazo ? ` La más próxima vence el ${formatoDiaCorto(new Date(`${pendientes[0].plazo}T00:00:00Z`))}.` : "";
  return {
    codigo,
    titulo,
    cumple: false,
    detalle: `${n === 1 ? "Una observación" : `${n} observaciones`} de ${deQuien} sin responder.${plazo}`,
    resuelve: "El equipo corrige lo observado y registra la respuesta en Observaciones de la radicación.",
    quien: "persona",
    pedido: "Ayúdame a responder las observaciones de la radicación: qué piden y qué hay que corregir en el proyecto.",
  };
}
