import type { ObservacionIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import { costoSinValor } from "./forma";

/**
 * Veces que el ideador puede proponer la idea en una ideación: la primera y
 * una más con las observaciones del validador. Si tampoco pasa, la idea llega
 * a la persona con las observaciones a la vista. También corrige una idea que
 * pasó con observaciones medias (ver `convieneCorregir`).
 */
export const MAX_RONDAS = 2;

/** El código decide si pasa, no el modelo: pasa si no hay observaciones de severidad alta. */
export function dictamen(salida: { resumen: string; observaciones: ObservacionIdea[] }): ValidacionIdea {
  return { ...salida, pasa: !salida.observaciones.some((o) => o.severidad === "alta") };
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
  const falta = (aspecto: string, detalle: string, sugerencia: string) => faltan.push({ aspecto, severidad: "media", detalle, sugerencia });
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
