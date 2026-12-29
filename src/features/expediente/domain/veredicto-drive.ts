import type { DriveExpediente } from "../types";
import type { avanceDrive } from "./avance-drive";

type Carpeta = NonNullable<DriveExpediente["carpeta"]>;

export type VeredictoDrive = {
  /** Una sola frase sobre la carpeta. Lo que el equipo tiene que atender va aparte y siempre a la vista. */
  titular: string;
  senal: "pausa" | "actividad" | "error" | "aviso" | "espera" | "vacia" | "revisada" | "al_dia";
  /** Qué puede usar Hugo ya. Null si todavía no hay nada que decir. */
  apoyo: string | null;
  /** Qué hacer o qué esperar, cuando el titular no basta. */
  ayuda: string | null;
  accion: "reanudar" | "revisar" | null;
  /** El error como lo guardó el servidor, si el titular no lo dice tal cual. */
  errorOriginal: string | null;
  /** Se sabe cuántos archivos hay: la última revisión terminó y no quedan tandas. */
  totalConocido: boolean;
};

/** Errores de la carpeta que escribe el gestor y que el equipo entiende. Los demás son técnicos. */
const ERRORES_CLAROS = [/^La carpeta tiene más de /, /^El enlace no es de una carpeta/, /^Drive tardó demasiado en responder/];

const archivos = (n: number) => (n === 1 ? "1 archivo" : `${n} archivos`);

/**
 * Lo que dice la tarjeta de Drive. Varios estados pueden darse a la vez: gana
 * el primero. «Al día» solo sale si no queda nada por copiar, leer, comprobar
 * ni atender.
 */
export function veredictoDrive(carpeta: Carpeta, avance: ReturnType<typeof avanceDrive>, buscandoCambios: boolean): VeredictoDrive {
  const { estado, ultimoError, porCopiar, comprobando } = carpeta;
  const base = {
    apoyo: avance.listos > 0
      ? `${archivos(avance.listos)} ${avance.listos === 1 ? "listo" : "listos"} para Hugo`
      : avance.enDrive > 0 ? "Ningún archivo listo para Hugo" : null,
    ayuda: null,
    accion: null,
    errorOriginal: null,
    totalConocido: estado === "activa" && !ultimoError && porCopiar === 0 && carpeta.ultimaSincronizacion !== null,
  };

  if (estado === "pausada") {
    return {
      ...base,
      titular: "En pausa. Los cambios de Drive no llegan",
      senal: "pausa",
      accion: "reanudar",
      // Pausar borra si faltaba el acceso, así que no se pide compartirla otra vez.
      ayuda: ultimoError ? "La última revisión falló. Al reanudar se intenta de nuevo." : null,
      errorOriginal: ultimoError,
    };
  }
  // Antes que la búsqueda de cambios: una carpeta grande llega en tandas y la fecha no cambia hasta la última.
  if (porCopiar > 0) {
    return { ...base, titular: porCopiar === 1 ? "Falta 1 archivo por copiar" : `Faltan ${porCopiar} archivos por copiar`, senal: "actividad" };
  }
  if (buscandoCambios) return { ...base, titular: "Buscando cambios en Drive", senal: "actividad" };
  if (estado === "sin_acceso") {
    return {
      ...base,
      titular: "El gestor no puede ver la carpeta",
      senal: "error",
      accion: "revisar",
      ayuda: "Dejó de estar compartida o está en la papelera de Drive. Lo copiado se conserva.",
    };
  }
  if (ultimoError) {
    const claro = ERRORES_CLAROS.some((e) => e.test(ultimoError));
    return {
      ...base,
      titular: claro ? ultimoError.replace(/\.$/, "") : "No se pudo revisar la carpeta",
      senal: "error",
      accion: "revisar",
      ayuda: "Lo copiado se conserva.",
      errorOriginal: claro ? null : ultimoError,
    };
  }
  if (!carpeta.ultimaSincronizacion) return { ...base, titular: "Copiando la carpeta por primera vez", senal: "actividad" };
  if (carpeta.atrasada) return { ...base, titular: "La carpeta lleva horas sin revisarse", senal: "aviso", accion: "revisar", ayuda: "Puede que falten cambios recientes de Drive." };
  if (comprobando > 0) {
    return {
      ...base,
      titular: comprobando === 1 ? "Comprobando 1 archivo que ya no aparece en Drive" : `Comprobando ${comprobando} archivos que ya no aparecen en Drive`,
      senal: "espera",
    };
  }
  if (avance.leyendo > 0) {
    return { ...base, titular: `${archivos(avance.leyendo)} ${avance.leyendo === 1 ? "pendiente" : "pendientes"} de lectura`, senal: "espera" };
  }
  // No se dice que esté vacía: lo que el equipo quitó del expediente sigue en Drive.
  if (avance.enDrive === 0) return { ...base, titular: "No hay archivos de esta carpeta en el expediente", senal: "vacia" };
  if (avance.porAtender.length > 0) return { ...base, titular: `Revisada ${carpeta.revisada}`, senal: "revisada" };
  return { ...base, titular: "Al día", senal: "al_dia" };
}

const ZONA = "America/Bogota";
const dia = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: ZONA });
const hora = new Intl.DateTimeFormat("es-CO", { timeStyle: "short", timeZone: ZONA });
const diaYMes = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", timeZone: ZONA });
const diaMesYAnio = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: ZONA });

/** «hoy, 9:11 p. m.», «ayer, …» o «el 12 de diciembre, …», en hora de Colombia. */
export function cuandoSeReviso(fecha: Date, ahora: Date): string {
  const [d, hoy, ayer] = [fecha, ahora, new Date(ahora.getTime() - 24 * 60 * 60_000)].map((f) => dia.format(f));
  const cual = d === hoy ? "hoy" : d === ayer ? "ayer" : `el ${(d.slice(0, 4) === hoy.slice(0, 4) ? diaYMes : diaMesYAnio).format(fecha)}`;
  return `${cual}, ${hora.format(fecha)}`;
}
