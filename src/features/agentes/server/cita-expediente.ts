import "server-only";
import type { CitaRespaldo } from "@/db/schema/modelos-mga";
import { fragmentoTraeNumero } from "@/features/mga/domain/respaldo";
import { documentoPorNombre } from "@/features/expediente/server/leer-documento-expediente";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { ubicarCita, type Lectura } from "../domain/soportes";

/**
 * La cita de un documento del expediente que respalda una cifra, verificada
 * por el código: el documento es del proyecto (no una copia de la
 * biblioteca), el fragmento está en lo que Hugo leyó en este turno y trae el
 * número suelto en alguna de sus formas (`numeros`, p. ej. 0,08 y 8 para un
 * porcentaje). Sin números no se busca ninguno. Devuelve la cita o el error para Hugo.
 */
export function verificarCita(
  documentos: ContextoFase["documentos"],
  lecturas: readonly Lectura[],
  { documento, fragmento }: { documento: string; fragmento: string },
  numeros: readonly number[],
): { cita: CitaRespaldo } | { error: string } {
  const encontrado = documentoPorNombre(documentos, documento);
  if ("candidatos" in encontrado) return { error: `"${documento}" no es un documento del expediente. Usa el nombre exacto que devuelve leerDocumentoExpediente.` };
  const { doc } = encontrado;
  if (doc.referencia) return { error: `"${doc.nombre}" es una copia de la biblioteca de referencia, no un soporte del proyecto.` };
  const ubicada = ubicarCita(doc.nombre, fragmento, lecturas);
  if ("error" in ubicada) return ubicada;
  if (numeros.length > 0 && !numeros.some((n) => fragmentoTraeNumero(ubicada.fragmento, n))) {
    return { error: `La cita no trae el número ${numeros[0].toLocaleString("es-CO")}. Cita el fragmento donde aparece la cifra.` };
  }
  return { cita: { documentoId: doc.id, versionId: doc.versionId, documento: doc.nombre, pagina: ubicada.pagina, fragmento: ubicada.fragmento } };
}
