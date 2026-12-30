import type { ObservacionIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import type { RevisionElementos } from "../schemas";
import { costoSinValor } from "./forma";

/**
 * Veces que el ideador puede proponer la idea en una ideación: la primera y
 * una más con las observaciones del validador. Si tampoco pasa, la idea llega
 * a la persona con las observaciones a la vista. También corrige una idea que
 * pasó con observaciones medias (ver `convieneCorregir`).
 */
export const MAX_RONDAS = 2;

/** Una frase, o su cierre tras una coma o una «y», que dice que no hay observaciones. */
const SIN_OBSERVACIONES = /(^|[.!?]\s+|,?\s+y\s+|,\s*)((?:no\s+(?:hay|quedan|tiene|encontré|encuentro)|sin)\s+(?:\p{L}+\s+)?observaciones[^.!?]*)/giu;

/**
 * El resumen sin la frase que niega las observaciones que sí hay. El modelo lo
 * escribe antes de que el código agregue las suyas, y la ficha mostraba «No hay
 * observaciones de severidad alta ni media» junto a una media.
 */
export function resumenCoherente(resumen: string, observaciones: readonly ObservacionIdea[]): string {
  const limpio = resumen.replace(SIN_OBSERVACIONES, (todo: string, antes: string, frase: string) => {
    const nombradas = (["alta", "media", "baja"] as const).filter((s) => new RegExp(`\\b${s}s?\\b${s === "alta" ? "|\\bgraves\\b" : ""}`, "i").test(frase));
    const falsa = observaciones.some((o) => !nombradas.length || nombradas.includes(o.severidad));
    if (!falsa) return todo;
    return /^[.!?]/.test(antes) ? antes[0] : "";
  });
  if (limpio === resumen) return resumen;
  return limpio.replace(/([.!?])\s*[.!?]/g, "$1").replace(/^[.\s]+/, "").trim() || "El validador dejó observaciones por revisar.";
}

/** El código decide si pasa, no el modelo: pasa si no hay observaciones de severidad alta. */
export function dictamen(salida: { resumen: string; observaciones: ObservacionIdea[] }): ValidacionIdea {
  return { ...salida, resumen: resumenCoherente(salida.resumen, salida.observaciones), pasa: !salida.observaciones.some((o) => o.severidad === "alta") };
}

/**
 * Si vale la pena que el ideador corrija antes de entregar. Con solo las altas,
 * una idea pasó en la primera versión con los soportes vacíos y una causa mal
 * citada, y el equipo tuvo que dictar cada corrección en el chat.
 */
export const convieneCorregir = (validacion: ValidacionIdea) => validacion.observaciones.some((o) => o.severidad !== "baja");

/**
 * Secciones que el perfil dejó vacías y no deberían estarlo. Las revisa el
 * código porque el modelo las devuelve vacías sin decirlo. Son medias: no
 * impiden aprobar, pero hacen que el ideador las complete.
 */
export function seccionesVacias(perfil: PerfilIdea): ObservacionIdea[] {
  const faltan: ObservacionIdea[] = [];
  const falta = (aspecto: string, detalle: string, sugerencia: string) => faltan.push({ aspecto, severidad: "media", detalle, sugerencia, origen: "codigo" });
  if (perfil.soportes.length === 0) {
    falta("soportes", "La lista de soportes está vacía.", "Lista lo que el Anexo 1 y la modalidad exigen y todavía no está firmado o no está en el expediente, con quién expide cada uno.");
  }
  if (perfil.alineacion.length === 0) {
    falta("coherencia", "La idea no dice con qué planes de desarrollo se alinea.", "Agrega el plan nacional y el territorial con lo que traigan el expediente o la investigación. Si el programa no aparece, dilo en los datos por confirmar.");
  }
  const sinCosto = !perfil.costoEstimado || costoSinValor(perfil.costoEstimado.rango);
  if (perfil.vacios.length === 0 && (perfil.poblacion.cantidad === null || sinCosto)) {
    falta("evidencia", "Falta la cifra de población o el costo y la lista de datos por confirmar está vacía.", "Busca la cifra en las tablas del expediente. Lo que no aparezca va en los datos por confirmar, con quién lo entrega.");
  }
  return faltan;
}

/**
 * Una dotación con cotizaciones que la idea propuso en prefactibilidad. En
 * esa fase solo se presupuestan estudios, y el presupuesto salía sin los bienes
 * aunque el expediente trajera sus cotizaciones. Si la fase la eligió el
 * equipo, es su decisión y no se observa.
 */
export function dotacionEnPrefactibilidad(perfil: PerfilIdea, faseDelEquipo: PerfilIdea["clasificacion"]["fase"]): ObservacionIdea[] {
  const { fase, tipoIntervencion } = perfil.clasificacion;
  const { rango = "", base = "" } = perfil.costoEstimado ?? {};
  const cotizada = /[1-9]/.test(rango) && /cotiza|oferta/i.test(base);
  if (faseDelEquipo || fase !== "prefactibilidad" || tipoIntervencion !== "dotacion" || !cotizada) return [];
  return [
    {
      aspecto: "clasificacion",
      severidad: "media",
      detalle: "La idea propone prefactibilidad para una dotación que ya tiene cotizaciones. En esa fase solo se presupuestan estudios y diseños: los bienes quedarían por fuera del presupuesto.",
      sugerencia: "Propón factibilidad. Los certificados y soportes que faltan se consiguen en estructuración y van en soportes.",
      origen: "codigo",
    },
  ];
}

/**
 * Una idea de Reconstrucción sin el soporte que acredita la afectación. Lo
 * revisa el código: el modelo tomaba por esa certificación el consolidado de
 * habitabilidad o el conteo de estudiantes. Si no hay soportes, ya lo dice
 * `seccionesVacias`.
 */
export function reconstruccionSinAcreditar(perfil: PerfilIdea, modalidadDelEquipo: PerfilIdea["clasificacion"]["modalidad"]): ObservacionIdea[] {
  if ((modalidadDelEquipo ?? perfil.clasificacion.modalidad) !== "oxi_reconstruccion" || perfil.soportes.length === 0) return [];
  if (perfil.soportes.some((s) => /afectaci[oó]n|\bdaños?\b/i.test(`${s.documento} ${s.motivo}`))) return [];
  return [
    {
      aspecto: "soportes",
      severidad: "media",
      detalle: "La idea es de Reconstrucción y ningún soporte de la lista acredita la afectación que causó la emergencia.",
      sugerencia: "Agrega la certificación de afectación, que expide el representante legal de la entidad territorial, con el daño o la interrupción del servicio y su relación con la emergencia.",
      origen: "codigo",
    },
  ];
}

/** Las observaciones como se las devuelve el validador al ideador. */
export function textoObservaciones(validacion: ValidacionIdea): string {
  const lineas = validacion.observaciones.map(
    (o) => `- [${o.severidad}] ${o.aspecto}: ${o.detalle} Qué cambiar: ${o.sugerencia}`,
  );
  return `${validacion.resumen}\n${lineas.join("\n")}`;
}

/** El veredicto en palabras: el resumen lo escribe el modelo y puede sonar favorable en una idea que no pasa. */
export function textoVeredicto({ pasa, observaciones }: Pick<ValidacionIdea, "pasa" | "observaciones">): string {
  if (pasa) return "PASA: sin observaciones de severidad alta.";
  const altas = observaciones.filter((o) => o.severidad === "alta").length;
  return `NO PASA: ${altas} ${altas === 1 ? "observación" : "observaciones"} de severidad alta por resolver antes de aprobar la idea.`;
}

/** El número de una etiqueta como "E4", o null si no es de esa letra. */
export function numeroDeEtiqueta(etiqueta: string, letra: string): number | null {
  const m = /^([A-Z])(\d+)$/.exec(etiqueta.trim().toUpperCase());
  return m && m[1] === letra ? Number(m[2]) : null;
}

/**
 * Las observaciones que salen de revisar cada causa y cada efecto. El modelo
 * responde sí o no por elemento y el código decide: con la regla solo en las
 * instrucciones, el validador dejaba pasar un efecto que repetía una causa.
 */
export function observacionesDeRevision({ causas, efectos }: RevisionElementos, perfil: PerfilIdea): ObservacionIdea[] {
  // Cada elemento una vez, con su posición. Una etiqueta que no está en la lista se ignora.
  const revisados = <T extends { etiqueta: string }>(revision: readonly T[], letra: string, lista: readonly string[]) => [
    ...new Map(
      revision.flatMap((r) => {
        const n = numeroDeEtiqueta(r.etiqueta, letra);
        return n !== null && lista[n - 1] !== undefined ? [[n, r] as const] : [];
      }),
    ),
  ];
  const media = (aspecto: string, que: string, r: { razon: string; sugerencia: string | null }, sugerencia: string): ObservacionIdea => ({
    aspecto,
    severidad: "media",
    detalle: [que, r.razon.trim()].filter(Boolean).join(" "),
    sugerencia: r.sugerencia?.trim() || sugerencia,
    origen: "codigo",
  });

  return [
    ...revisados(causas, "C", perfil.causas).flatMap(([n, c]) => {
      if (!c.esDirecta) return [media("problema", `La causa ${n} no es una causa directa del problema.`, c, "Inclúyela dentro de la causa directa que explica o quítala.")];
      if (c.tieneObjetivo || c.objetivo !== "ninguno") return [];
      return [media("coherencia", `Ningún objetivo específico ataca la causa ${n}.`, c, "Agrega el objetivo específico que la ataca o quita la causa si el proyecto no la atiende.")];
    }),
    ...revisados(efectos, "E", perfil.efectos).flatMap(([n, e]) => {
      const causa = e.repite ? numeroDeEtiqueta(e.repiteCausa, "C") : null;
      if (causa !== null && perfil.causas[causa - 1] !== undefined) {
        return [media("problema", `El efecto ${n} repite la causa ${causa}.`, e, "Cámbialo por lo que esa causa termina produciendo en la población, o quítalo.")];
      }
      if (e.esConsecuencia) return [];
      return [media("problema", `El efecto ${n} no es una consecuencia del problema.`, e, "Cámbialo por lo que el problema le produce a la población o al territorio, o quítalo.")];
    }),
  ];
}

/** Desde qué parte de sus palabras en común un efecto y una causa pueden ser el mismo hecho. */
const PARECIDO = 0.6;
const palabrasDe = (texto: string) =>
  new Set(texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z]{4,}/g) ?? []);

/** Los efectos escritos casi con las palabras de una causa, para que el validador los mire: decide él. */
function avisosDeParecido({ causas, efectos }: PerfilIdea): string[] {
  return efectos.flatMap((efecto, i) => {
    const suyas = [...palabrasDe(efecto)];
    if (suyas.length < 4) return [];
    const parecida = causas.findIndex((c) => {
      const deCausa = palabrasDe(c);
      return suyas.filter((p) => deCausa.has(p)).length / suyas.length >= PARECIDO;
    });
    return parecida === -1 ? [] : [`E${i + 1} usa casi las mismas palabras que C${parecida + 1}: revisa si cuentan el mismo hecho.`];
  });
}

/** Las causas, los efectos y los objetivos con su etiqueta: con posiciones numéricas el modelo contaba desde 0. */
export function textoElementos(perfil: PerfilIdea): string {
  const lista = (letra: string, items: readonly string[]) => items.map((texto, i) => `${letra}${i + 1}: ${texto}`);
  return [
    "=== ELEMENTOS PARA REVISAR (C: causa, E: efecto, O: objetivo específico) ===",
    ...lista("C", perfil.causas),
    ...lista("E", perfil.efectos),
    ...lista("O", perfil.objetivosEspecificos),
    ...avisosDeParecido(perfil),
  ].join("\n");
}

/** Quita las observaciones del modelo que repiten un elemento que ya observó la revisión, salvo las altas. */
export function sinRepetirRevision(observaciones: readonly ObservacionIdea[], deRevision: readonly ObservacionIdea[]): ObservacionIdea[] {
  const elemento = (o: ObservacionIdea) => /\b(?:causa|efecto) \d+/i.exec(o.detalle)?.[0].toLowerCase();
  const observados = new Set(deRevision.map(elemento));
  return observaciones.filter((o) => {
    const suyo = elemento(o);
    return o.severidad === "alta" || (o.aspecto !== "problema" && o.aspecto !== "coherencia") || !suyo || !observados.has(suyo);
  });
}
