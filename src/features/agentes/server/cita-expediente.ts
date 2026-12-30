import "server-only";
import { z } from "zod";
import type { CitaRespaldo } from "@/db/schema/modelos-mga";
import { fragmentoTraeNumero } from "@/features/mga/domain/respaldo";
import { documentoPorNombre } from "@/features/expediente/server/leer-documento-expediente";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { pasajesConNumero, ubicarCita, type Lectura } from "../domain/soportes";

/** La cita de una cifra como la pide Hugo. */
export const citaSchema = z.object({
  documento: z.string(),
  fragmento: z.string().max(500).optional().describe("Frase literal con el número. Si no la tienes a la mano, omítela: el código busca el número en lo que leíste."),
  pasaje: z.number().int().positive().optional().describe("El número del pasaje, si la herramienta te devolvió varios para elegir."),
});
export type CitaPedida = z.infer<typeof citaSchema>;

/**
 * La cita de un documento del expediente que respalda una cifra, verificada
 * por el código: el documento es del proyecto (no una copia de la
 * biblioteca), el fragmento está en lo que Hugo leyó en este turno y trae el
 * número suelto en alguna de sus formas (`numeros`, p. ej. 0,08 y 8 para un
 * porcentaje). Sin números no se busca ninguno. Devuelve la cita o el error para Hugo.
 *
 * Sin `fragmento`, el código busca el número en lo leído: si está en un solo
 * pasaje, ese es la cita. Si está en varios, o la frase no sirve, el error los
 * trae numerados y Hugo elige con `pasaje`, sin volver a copiar texto.
 */
export function verificarCita(
  documentos: ContextoFase["documentos"],
  lecturas: readonly Lectura[],
  { documento, fragmento, pasaje }: CitaPedida,
  numeros: readonly number[],
): { cita: CitaRespaldo } | { error: string } {
  const encontrado = documentoPorNombre(documentos, documento);
  if ("candidatos" in encontrado) return { error: `"${documento}" no es un documento del expediente. Usa el nombre exacto que devuelve leerDocumentoExpediente.` };
  const { doc } = encontrado;
  if (doc.referencia) return { error: `"${doc.nombre}" es una copia de la biblioteca de referencia, no un soporte del proyecto.` };
  const pasajes = pasajesConNumero(doc.nombre, numeros, lecturas);
  const numero = numeros[0]?.toLocaleString("es-CO");
  const paraElegir =
    pasajes.length > 0
      ? ` Pasajes de "${doc.nombre}" con el número, para citar uno con \`pasaje\` si dice lo mismo que la cifra: ${pasajes.map((p, i) => `${i + 1}) «${p}»`).join(" ")}`
      : "";
  if (pasaje !== undefined && !pasajes[pasaje - 1]) return { error: `No hay un pasaje ${pasaje} con ese número en "${doc.nombre}".${paraElegir}` };
  const elegido = pasaje !== undefined ? pasajes[pasaje - 1] : (fragmento ?? (pasajes.length === 1 ? pasajes[0] : null));
  if (elegido === null) {
    const leido = lecturas.some((l) => l.documento === doc.nombre);
    if (pasajes.length > 0) return { error: `El número ${numero} está en varios pasajes.${paraElegir}` };
    if (leido && numeros.length > 0) return { error: `El número ${numero} no aparece en lo que leíste de "${doc.nombre}". Lee el tramo que lo trae o cita el documento correcto.` };
  }
  const ubicada = ubicarCita(doc.nombre, elegido ?? "", lecturas);
  if ("error" in ubicada) return { error: `${ubicada.error}${paraElegir}` };
  if (numeros.length > 0 && !numeros.some((n) => fragmentoTraeNumero(ubicada.fragmento, n))) {
    return { error: `La cita no trae el número ${numero}.${paraElegir || " Cita el fragmento donde aparece la cifra."}` };
  }
  return { cita: { documentoId: doc.id, versionId: doc.versionId, documento: doc.nombre, pagina: ubicada.pagina, fragmento: ubicada.fragmento } };
}
