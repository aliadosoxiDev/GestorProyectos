import type { PendienteCertificado } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";

/** Como los clasifica Hugo: `proyecto` es de todos los documentos y ya va una vez en la propuesta. */
export type PendienteDeHugo = { texto: string; clase: PendienteCertificado["clase"] | "contradiccion" | "proyecto" };

/** Lo que siempre pone quien firma, lo clasifique como lo clasifique el modelo. */
const DE_LA_ENTIDAD = /servicios? (publicos?|de (agua|acueducto|energia))|fecha de expedicion|nombre (completo )?(y (cargo|documento)|del? (la )?(alcalde|alcaldesa|gobernador|secretari|representante|autoridad|firmante|quien))/;

/** Temas de todo el proyecto: si ya están anotados una vez, no se repiten en cada documento. */
const TEMAS = [/fiducia|contribuyente/, /presupuesto/];

/** Las palabras que dicen de qué trata un punto. */
const palabras = (texto: string) => new Set(claveEncabezado(texto).match(/[\p{L}\d]{6,}/gu) ?? []);

/** Desde esta parte de sus palabras en común, los dos puntos hablan de lo mismo. */
const MISMO_TEMA = 0.6;

function yaAnotado(texto: string, delProyecto: readonly string[]) {
  const suyas = [...palabras(texto)];
  return delProyecto.some((p) => {
    if (TEMAS.some((t) => t.test(claveEncabezado(p)) && t.test(claveEncabezado(texto)))) return true;
    const otras = palabras(p);
    return suyas.length >= 3 && suyas.filter((w) => otras.has(w)).length / suyas.length >= MISMO_TEMA;
  });
}

/** Sin raya ni punto y coma, que no van en los textos de la app. */
export const textoPendiente = (texto: string) =>
  texto
    .replace(/\s*\u003b\s*/g, ", ")
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

/** Los pendientes de todo el proyecto que se muestran: una lista que se pueda leer. */
const MAX_DEL_PROYECTO = 8;

/** Pedir un certificado o la verificación de otra financiación no es un pendiente: los certificados los redacta el paquete y el cruce con otros libros va aparte. */
const LO_HACE_EL_PAQUETE = /^(obtener|conseguir|solicitar|expedir|tramitar)\b.*\bcertifica(do|dos|cion|ciones)\b/;

export const pendientesDelProyecto = (lista: readonly { accion: string; motivo: string }[]) =>
  [...new Set(lista.filter((p) => !LO_HACE_EL_PAQUETE.test(claveEncabezado(p.accion))).map(({ accion, motivo }) => textoPendiente([accion.trim().replace(/\.$/, ""), motivo.trim()].filter(Boolean).join(". "))).filter(Boolean))].slice(0, MAX_DEL_PROYECTO);

/** Los pendientes del documento, sin repetir ni los que son de todo el proyecto. Primero lo que impide firmar. */
export function pendientesDelDocumento(lista: readonly PendienteDeHugo[], delProyecto: readonly string[] = []): PendienteCertificado[] {
  const vistos = new Set<string>();
  const propios = lista.flatMap(({ texto, clase }) => {
    const limpio = textoPendiente(texto);
    const clave = claveEncabezado(limpio).replace(/\.$/, "");
    if (!clave || clase === "proyecto" || vistos.has(clave) || yaAnotado(limpio, delProyecto)) return [];
    vistos.add(clave);
    if (DE_LA_ENTIDAD.test(clave)) return [{ texto: limpio, clase: "entidad" as const }];
    return [{ texto: limpio, clase: clase === "contradiccion" ? ("firma" as const) : clase }];
  });
  return porClase(propios).flatMap((g) => g.pendientes);
}

const CLASES = ["firma", "equipo", "entidad"] as const;

/** Un punto como se muestra. `sinClasificar`: es de antes de que Hugo dijera quién lo resuelve. */
export type PendienteListado = PendienteCertificado & { sinClasificar?: boolean };

/** Los documentos de antes guardaron solo el texto: cuentan como puntos del equipo, marcados porque alguno puede impedir la firma. */
export const conClase = (lista: readonly (string | PendienteCertificado)[]): PendienteListado[] =>
  lista.map((p) => (typeof p === "string" ? { texto: p, clase: "equipo", sinClasificar: true } : p));

/** Los puntos como se leen en la página: lo que impide firmar, lo que nadie clasificó, lo del equipo y lo de quien firma. */
export function gruposDePuntos(lista: readonly PendienteListado[]) {
  const de = (grupo: "firma" | "sinClasificar" | "equipo" | "entidad", puntos: PendienteListado[]) => (puntos.length ? [{ grupo, puntos }] : []);
  return [
    ...de("firma", lista.filter((p) => p.clase === "firma")),
    ...de("sinClasificar", lista.filter((p) => p.clase === "equipo" && p.sinClasificar)),
    ...de("equipo", lista.filter((p) => p.clase === "equipo" && !p.sinClasificar)),
    ...de("entidad", lista.filter((p) => p.clase === "entidad")),
  ];
}

const porClase = (lista: readonly PendienteCertificado[]) =>
  CLASES.flatMap((clase) => {
    const pendientes = lista.filter((p) => p.clase === clase);
    return pendientes.length ? [{ clase, pendientes }] : [];
  });

/** Lo que tiene que resolver el equipo antes de enviar: lo que llena la entidad no cuenta. */
export const porResolver = (lista: readonly PendienteCertificado[]) => lista.filter((p) => p.clase !== "entidad").length;
