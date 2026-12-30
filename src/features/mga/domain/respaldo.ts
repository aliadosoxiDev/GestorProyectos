import type { CitaRespaldo, Dato, Respaldo } from "@/db/schema/modelos-mga";
import type { ValorMagnitud } from "./operaciones";

/**
 * El número que una cita debe traer para respaldar una cifra: la cantidad de
 * la magnitud o el valor. Null si la cifra está vacía.
 */
export function numeroDe(valor: number | ValorMagnitud | null): number | null {
  if (valor === null) return null;
  return typeof valor === "number" ? valor : valor.cantidad;
}

/**
 * Las formas en que un número suele aparecer en un documento colombiano: 1.234,
 * 1234, 1 234 y, con decimales, 12,5 o 12.5.
 */
export function formasDeNumero(n: number): string[] {
  const entero = Math.trunc(Math.abs(n));
  const decimales = Math.abs(n) - entero;
  const digitos = String(entero);
  const conPuntos = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const conEspacios = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const conComas = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const bases = [...new Set([digitos, conPuntos, conEspacios, conComas])];
  if (decimales === 0) return bases;
  const parte = String(Math.round(decimales * 100) / 100).slice(2);
  return bases.flatMap((b) => [`${b},${parte}`, `${b}.${parte}`]);
}

/**
 * Si el fragmento trae el número como número suelto (no como parte de otro
 * más largo: 387 no está en 1.387 ni en 3870). El código decide si la cita
 * respalda la cifra, no Hugo.
 */
export function fragmentoTraeNumero(fragmento: string, n: number): boolean {
  return posicionDelNumero(fragmento, n) !== null;
}

/** Dónde aparece el número suelto por primera vez, con su largo. Null si no aparece. */
function posicionDelNumero(texto: string, n: number): { inicio: number; largo: number } | null {
  let mejor: { inicio: number; largo: number } | null = null;
  for (const forma of formasDeNumero(n)) {
    const escapado = forma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hallado = new RegExp(`(?<![\\d.,])${escapado}(?:[.,]0{1,2}(?!\\d))?(?![\\d]|[.,]\\d)`, "u").exec(texto);
    if (hallado && (!mejor || hallado.index < mejor.inicio)) mejor = { inicio: hallado.index, largo: forma.length };
  }
  return mejor;
}

/**
 * El tramo literal de un fragmento alrededor del número, cortado en espacios y
 * con los espacios juntados: lo que queda como cita de una cifra. Null si el
 * número no aparece suelto.
 */
export function extractoConNumero(texto: string, n: number, radio = 140): string | null {
  const pos = posicionDelNumero(texto, n);
  if (!pos) return null;
  let desde = Math.max(0, pos.inicio - radio);
  let hasta = Math.min(texto.length, pos.inicio + pos.largo + radio);
  if (desde > 0) desde = texto.indexOf(" ", desde) + 1 || desde;
  if (hasta < texto.length) hasta = texto.lastIndexOf(" ", hasta) > pos.inicio + pos.largo ? texto.lastIndexOf(" ", hasta) : hasta;
  return texto.slice(desde, hasta).replace(/\s+/g, " ").trim();
}

/** Todos los tramos del texto que traen el número, sin montarse uno sobre otro. */
export function extractosConNumero(texto: string, n: number, radio = 90): string[] {
  const extractos: string[] = [];
  let resto = texto;
  for (let pos = posicionDelNumero(resto, n); pos; pos = posicionDelNumero(resto, n)) {
    // Un corte en la mitad de un número lo dejaría como otro número.
    const corte = resto.slice(pos.inicio + pos.largo + radio).search(/\s/);
    const hasta = corte < 0 ? resto.length : pos.inicio + pos.largo + radio + corte;
    const extracto = extractoConNumero(resto.slice(0, hasta), n, radio);
    if (extracto) extractos.push(extracto);
    resto = resto.slice(hasta);
  }
  return extractos;
}

const normalizar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Las palabras de cuatro letras o más, sin tildes: con qué se ordenan los fragmentos candidatos. */
export function palabrasClave(textos: readonly (string | null | undefined)[]): string[] {
  const palabras = textos.flatMap((t) => normalizar(t ?? "").match(/\p{L}{4,}/gu) ?? []);
  return [...new Set(palabras)];
}

/** Cuántas de las palabras clave trae el fragmento. */
export function coincidencias(fragmento: string, palabras: readonly string[]): number {
  const texto = normalizar(fragmento);
  return palabras.filter((p) => texto.includes(p)).length;
}

/**
 * El respaldo de una cifra cuando una persona la escribe en el panel: queda
 * confirmada por ella. Si no cambió el valor, conserva la cita que tuviera.
 */
export function respaldoAlEditar(anterior: Dato<unknown>, valorNuevo: unknown, por: string): Respaldo {
  const mismo = JSON.stringify(anterior.valor) === JSON.stringify(valorNuevo);
  // Confirmar la que salió del alcance no la suelta de ahí: si el alcance cambia, se vuelve a contar.
  if (mismo && anterior.respaldo.tipo === "confirmado" && anterior.respaldo.alcance) return { ...anterior.respaldo, por };
  const cita = anterior.respaldo.tipo === "sin_respaldo" ? null : anterior.respaldo.cita;
  return { tipo: "confirmado", por, cita: mismo ? cita : null };
}

/**
 * De dónde sale un dato del modelo, para una columna de fuente: el documento y
 * la página de su cita, o que lo confirmó el equipo. Null si no tiene valor o
 * no tiene respaldo.
 */
export function fuenteEnTexto(d: Dato<unknown>): string | null {
  if (d.valor === null) return null;
  const cita = d.respaldo.tipo === "sin_respaldo" ? null : d.respaldo.cita;
  if (cita) return `${cita.documento}${cita.pagina ? `, pág. ${cita.pagina}` : ""}`;
  if (d.respaldo.tipo !== "confirmado") return null;
  return d.respaldo.alcance ? "Alcance confirmado por el equipo" : "Confirmado por el equipo";
}

/** Los tres estados de respaldo, como los lee el equipo. */
export const NOMBRE_RESPALDO: Record<Respaldo["tipo"], string> = {
  con_fuente: "con fuente",
  confirmado: "confirmado",
  sin_respaldo: "sin respaldo",
};

/** Un fragmento del expediente con su documento, como lo trae `buscarFragmentosConNumero`. */
export type FragmentoExpediente = { versionId: string; documentoId: string; documento: string; pagina: number | null; texto: string };

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{1,5}$/i, "");

/**
 * La cita que respalda una cifra que Hugo sacó de un documento del expediente
 * y nombró en texto libre (la fuente de la población en la idea): el documento
 * cuyo nombre aparece en esa fuente, si es uno solo, y el primer fragmento suyo
 * que trae el número suelto. Null si la fuente no nombra un documento del
 * expediente o el documento no trae la cifra: entonces no hay respaldo.
 */
export function citaDesdeFuente(fuente: string | null, numero: number, fragmentos: readonly FragmentoExpediente[]): CitaRespaldo | null {
  if (!fuente) return null;
  const texto = normalizar(fuente);
  const nombrados = [...new Set(fragmentos.map((f) => f.documentoId))].filter((id) => {
    const nombre = normalizar(sinExtension(fragmentos.find((f) => f.documentoId === id)!.documento)).trim();
    return nombre.length >= 5 && texto.includes(nombre);
  });
  if (nombrados.length !== 1) return null;
  const fragmento = fragmentos.find((f) => f.documentoId === nombrados[0] && fragmentoTraeNumero(f.texto, numero));
  const extracto = fragmento && extractoConNumero(fragmento.texto, numero);
  if (!fragmento || !extracto) return null;
  return { documentoId: fragmento.documentoId, versionId: fragmento.versionId, documento: fragmento.documento, pagina: fragmento.pagina, fragmento: extracto };
}
