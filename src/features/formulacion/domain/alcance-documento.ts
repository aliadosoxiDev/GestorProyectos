import type { BloqueDocumento, DocumentoTecnico, ObservacionFormulacion } from "@/db/schema";
import { DOCUMENTO_ALCANCE, municipiosDeMas, textoAlcanceConfirmado, totalesConfirmados, type AlcanceConfirmado } from "@/features/alcance/domain/confirmado";
import { claveEncabezado } from "@/lib/libros";
import { bloqueEnTexto, documentoEnTexto } from "./documento-texto";

/** El alcance para el formulador y el validador, que leen el mismo contexto. */
export const textoAlcanceFormulacion = (a: AlcanceConfirmado) => `${textoAlcanceConfirmado(a)}

Es una decisión del equipo y dice qué cubre el proyecto:
- Manda sobre el expediente, la idea y la versión anterior del documento, que pueden traer un alcance viejo. Las sedes, los municipios, los componentes y las cantidades del documento técnico son estos en todos los capítulos. Una diferencia con un soporte no es una contradicción ni se observa.
- El documento dice el total de sedes y el de cada componente, y el consolidado por municipio sale de aquí. Una tabla con estas cifras lleva como fuente "${DOCUMENTO_ALCANCE}", con ese nombre exacto, que existe y respalda sus datos.
- La población, los porcentajes y los totales de un soporte viejo pueden contar sedes que ya no están. Se usan solo si se pueden recalcular con las de hoy. Si no, van por confirmar.
- No describas como beneficiarios los municipios ni los componentes que salieron.
- Un componente de la idea o del presupuesto que aquí no aparece, ni como que salió, se conserva con su fuente y queda en los vacíos como por confirmar en el alcance.`;

const bloquesDe = (c: DocumentoTecnico["capitulos"][number]): BloqueDocumento[] => [...c.bloques, ...c.apartados.flatMap((a) => a.bloques)];

/** Si el texto escribe el número, con o sin separador de miles. */
const escribe = (texto: string, n: number) => new RegExp(`(?<![\\d.,])${n.toLocaleString("en-US").replaceAll(",", "[.,\\s]?")}(?!\\d|[.,]\\d)`).test(texto);

/** Los municipios que salieron y tienen fila propia en una tabla: el documento los sigue contando. */
function filasDeMas(documento: DocumentoTecnico, a: AlcanceConfirmado): { capitulo: string; municipio: string }[] {
  const salieron = new Map(a.municipiosQueSalieron.map((m) => [claveEncabezado(m), m]));
  return documento.capitulos.flatMap((c) => {
    const celdas = bloquesDe(c).flatMap((b) => (b.tipo === "tabla" ? b.filas.flat() : []));
    return [...new Set(celdas.flatMap((celda) => salieron.get(claveEncabezado(celda)) ?? []))].map((municipio) => ({ capitulo: c.id, municipio }));
  });
}

/**
 * Lo que el documento dice distinto del alcance confirmado. Lo revisa el
 * código sobre el documento ya resuelto: recibir el alcance no garantiza que
 * el modelo lo use. En la prosa se puede nombrar un municipio para contar que
 * salió: solo se observan los objetivos, el nombre y las filas de las tablas.
 */
export function revisarAlcanceDocumento(documento: DocumentoTecnico, alcance: AlcanceConfirmado | null): ObservacionFormulacion[] {
  if (!alcance) return [];
  const objetivos = documento.capitulos.find((c) => c.id === "objetivos");
  const enObjetivos = municipiosDeMas([documento.nombreCorto, documento.arbolObjetivos?.centro ?? "", ...(objetivos ? bloquesDe(objetivos).map(bloqueEnTexto) : [])], alcance);
  const porCapitulo = Map.groupBy(filasDeMas(documento, alcance), (f) => f.capitulo);
  const texto = documentoEnTexto(documento);
  const faltan = totalesConfirmados(alcance).filter((t) => !escribe(texto, t.cifra));
  return [
    ...(enObjetivos.length > 0
      ? [{ capitulo: "objetivos", severidad: "media" as const, detalle: `El nombre o los objetivos mencionan municipios que salieron del alcance: ${enObjetivos.join(", ")}.`, sugerencia: "Quítalos de esos textos. Si salen del modelo MGA, corrígelos allá." }]
      : []),
    ...[...porCapitulo].map(([capitulo, filas]) => ({
      capitulo,
      severidad: "media" as const,
      detalle: `Una tabla cuenta municipios que salieron del alcance: ${filas.map((f) => f.municipio).join(", ")}.`,
      sugerencia: "Quita sus filas y vuelve a sumar los totales de la tabla.",
    })),
    ...(faltan.length > 0
      ? [{ capitulo: "alternativa", severidad: "media" as const, detalle: `El documento no dice estos totales del alcance confirmado: ${faltan.map((t) => t.texto).join(", ")}.`, sugerencia: `Escríbelos en la alternativa con la fuente "${DOCUMENTO_ALCANCE}" y corrige las cifras que vengan de un alcance anterior.` }]
      : []),
  ];
}
