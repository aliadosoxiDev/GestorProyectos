import type { CitaRespaldo, ModeloMga } from "@/db/schema/modelos-mga";
import type { SugerenciaMga } from "@/db/schema/textos-documento";
import { datosDelModelo, type RutaDato } from "./operaciones";
import { fragmentoTraeNumero, numeroDe } from "./respaldo";

export type DocumentoMga = Pick<CitaRespaldo, "documentoId" | "versionId" | "documento"> & { sugerencias: SugerenciaMga[] | null };
export type Tramo = { orden: number; pagina: number | null; texto: string };
export const claveDato = (ruta: RutaDato) =>
  "anio" in ruta ? `${ruta.dato}:${ruta.id}:${ruta.anio}` : "id" in ruta ? `${ruta.dato}:${ruta.id}` : ruta.dato;
export const compacto = (texto: string) => texto.replace(/\s+/g, " ").trim();

export function citaVigente(cita: CitaRespaldo, documentos: DocumentoMga[]) {
  return documentos.some(d => d.documentoId === cita.documentoId && d.versionId === cita.versionId);
}

const palabras = (texto: string) => ` ${texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Los municipios que los reportes nombran distinto de la DIVIPOLA. */
const NOMBRE_COMUN: Readonly<Record<string, string>> = {
  "Bogotá, D.C.": "Bogotá",
  "Santiago de Cali": "Cali",
  "Guadalajara de Buga": "Buga",
  "San José de Cúcuta": "Cúcuta",
  "San Andrés de Tumaco": "Tumaco",
  "San Sebastián de Mariquita": "Mariquita",
  "Cartagena de Indias": "Cartagena",
  "Santa Cruz de Mompox": "Mompós",
  "San José de Toluviejo": "Tolú Viejo",
  "Sotará - Paispamba": "Sotará",
  "Piendamó - Tunía": "Piendamó",
};

/**
 * Los municipios que nombra alguna cita del reporte de la UNGRD o de la
 * certificación, con su nombre de la DIVIPOLA o el de uso común. Que el
 * documento sea el oficial lo verifica quien lo adjunta.
 */
export function municipiosEnCitas(municipios: readonly string[], citas: readonly Pick<CitaRespaldo, "fragmento">[]) {
  const textos = citas.map((c) => palabras(c.fragmento));
  return municipios.filter((m) => textos.some((t) => t.includes(palabras(m)) || (m in NOMBRE_COMUN && t.includes(palabras(NOMBRE_COMUN[m])))));
}

export function municipiosSustentados(modelo: ModeloMga, soportes: DocumentoMga[], municipios: readonly string[]) {
  return municipiosEnCitas(municipios, (modelo.soporteTerritorio?.evidencias ?? []).filter((c) => citaVigente(c, soportes)));
}

export function migrarCitas(modelo: ModeloMga, doc: Omit<DocumentoMga, "sugerencias">, tramos: Tramo[]) {
  let cambios = 0;
  function migrar(cita: CitaRespaldo | null) {
    if (!cita || cita.documentoId !== doc.documentoId || cita.versionId === doc.versionId) return;
    const literal = compacto(cita.fragmento);
    const tramo = literal && tramos.find(t => compacto(t.texto).includes(literal));
    if (!tramo) return;
    Object.assign(cita, { versionId: doc.versionId, documento: doc.documento, pagina: tramo.pagina });
    cambios++;
  }
  for (const { dato } of datosDelModelo(modelo)) {
    if (dato.respaldo.tipo !== "sin_respaldo") migrar(dato.respaldo.cita);
  }
  for (const sitio of modelo.sitios) sitio.afectacion?.evidencias.forEach(migrar);
  modelo.soporteTerritorio?.evidencias.forEach(migrar);
  return cambios;
}

export function verificable(tramo: Tramo, fragmento: string, cantidad: number) {
  const literal = compacto(fragmento);
  return literal.length >= 10 && compacto(tramo.texto).includes(literal) &&
    fragmentoTraeNumero(literal, cantidad) && fragmentoTraeNumero(tramo.texto, cantidad);
}

export function pendientesModelo(modelo: ModeloMga, documentos: DocumentoMga[]) {
  return datosDelModelo(modelo).map(({ ruta, nombre, dato, clave }) => {
    const actual = numeroDe(dato.valor);
    const cita = dato.respaldo.tipo === "sin_respaldo" ? null : dato.respaldo.cita;
    const vencida = cita && !citaVigente(cita, documentos);
    // Una cifra de la preparación que falta la avisa la coherencia: aquí no se repite.
    const motivo = actual === null ? (clave ? "Falta la cifra" : null) : vencida ? "Respaldo por revisar" :
      dato.respaldo.tipo === "sin_respaldo" ? "Sin respaldo" : null;
    const valor = dato.valor;
    const contradice = (s: SugerenciaMga) => actual !== null && (actual !== s.cantidad ||
      (!!valor && typeof valor === "object" && (valor.anio !== s.anio || valor.unidad.toLowerCase() !== s.unidad?.toLowerCase())));
    const propuestas = documentos.flatMap(({ documento, versionId, sugerencias }) =>
      (sugerencias ?? []).filter(s => s.clave === claveDato(ruta) && s.nombre === nombre &&
        (contradice(s) || motivo || !cita)).map(s => ({
          ...s, documento, versionId, contradice: contradice(s),
        })));
    return { ruta, nombre, actual, valor, motivo, cita, propuestas };
  }).filter(p => p.motivo || p.propuestas.length).sort((a,b) => Number(!!b.motivo) - Number(!!a.motivo));
}
