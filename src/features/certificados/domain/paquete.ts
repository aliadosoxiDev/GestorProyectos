import type { LibroCotizacion } from "./libro-cotizacion";
import { CERTIFICADOS_OXI_R, nombreCertificado, type TipoCertificado } from "./catalogo";

/** Un archivo del paquete en el expediente: su tipo, su ámbito y dónde está guardado. Una cotización trae además el Excel del proveedor. */
export type ArchivoDelPaquete = { tipo: string; ambito: string; creado: Date; storagePath: string; libro?: LibroCotizacion | null };

/** Dónde va cada archivo dentro del zip y de dónde sale: se lee del expediente o, si es el Excel de una cotización, se arma. */
export type EntradaDelPaquete = { ruta: string } & ({ storagePath: string } | { libro: LibroCotizacion });

const comparar = new Intl.Collator("es", { numeric: true, sensitivity: "base" }).compare;

/** Sin los caracteres que Windows o macOS no aceptan en un nombre de archivo. Los dos puntos pasan a coma. */
const limpio = (nombre: string) =>
  nombre
    .replace(/\s*:\s*/g, ", ")
    .replace(/[\\/*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Quién firma un documento de todo el proyecto, como lo nombra la entidad en la carpeta. */
function firmante(tipo: TipoCertificado, departamental: boolean) {
  if (tipo.alcance !== "proyecto") return "";
  if (tipo.firma === "representante") return departamental ? " (Gobernador)" : " (Alcalde)";
  if (tipo.firma === "planeacion") return departamental ? " (Planeación Departamental)" : " (Planeación Municipal)";
  return "";
}

/**
 * El paquete como se envía a la entidad: un número por tipo de documento en
 * el orden del catálogo, contando solo los que tienen archivo. Un tipo con un
 * solo documento va en la raíz ("5. Certificado de la Secretaría de
 * Educación"). Uno con varios va en su carpeta, con subnúmeros del mismo
 * ancho ("6.01 Certificado del alcalde de Apía"). Los de municipio o
 * secretaría van por orden alfabético y las cotizaciones en el orden en que
 * se propusieron, cada una con el Excel del proveedor al lado. El anexo va en la raíz con su nombre.
 */
export function rutasDelPaquete(
  archivos: readonly ArchivoDelPaquete[],
  anexo: { nombre: string; storagePath: string } | null,
  departamental: boolean,
): EntradaDelPaquete[] {
  const entradas: EntradaDelPaquete[] = [];
  let numero = 0;
  for (const tipo of CERTIFICADOS_OXI_R as readonly TipoCertificado[]) {
    const delTipo = archivos
      .filter((a) => a.tipo === tipo.id)
      .sort((a, b) => (tipo.alcance === "grupo" ? a.creado.getTime() - b.creado.getTime() : comparar(a.ambito, b.ambito)));
    if (delTipo.length === 0) continue;
    numero++;
    const agregar = (ruta: string, a: ArchivoDelPaquete) => {
      entradas.push({ ruta: `${ruta}.docx`, storagePath: a.storagePath });
      if (a.libro) entradas.push({ ruta: `${ruta}.xlsx`, libro: a.libro });
    };
    const nombre = (a: ArchivoDelPaquete) => limpio(`${nombreCertificado(tipo, a.ambito)}${firmante(tipo, departamental)}`);
    if (delTipo.length === 1) {
      agregar(`${numero}. ${nombre(delTipo[0])}`, delTipo[0]);
      continue;
    }
    const carpeta = `${numero}. ${limpio(tipo.plural ?? tipo.nombre)}`;
    const ancho = String(delTipo.length).length;
    delTipo.forEach((a, i) => {
      agregar(`${carpeta}/${numero}.${String(i + 1).padStart(ancho, "0")} ${nombre(a)}`, a);
    });
  }
  if (anexo) entradas.push({ ruta: limpio(anexo.nombre), storagePath: anexo.storagePath });
  return entradas;
}
