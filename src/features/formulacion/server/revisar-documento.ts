import "server-only";
import type { DocumentoTecnico } from "@/db/schema";
import { GRUPOS } from "../domain/capitulos";
import type { InsumosFormulacion } from "../data/obtener-insumos-formulacion";
import { revisarElegibilidadDocumento } from "../domain/elegibilidad";
import { revisarFuentes } from "../domain/fuentes";
import { revisarPorConfirmar } from "../domain/por-confirmar";
import { dictamen, grupoDelDocumento } from "../domain/validacion";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { validarDocumento } from "./agente-validador";
import { contextoFormulacion, fuentesConocidas } from "./contexto";

export const PROPORCION_REFERENCIA = 0.4;

/** Mismos controles en la redacción y en los cambios del hilo, sin volver a redactar. */
export async function revisarDocumento(
  datos: InsumosFormulacion,
  documento: DocumentoTecnico,
  ronda: number,
  grupos?: Parameters<typeof revisarPorConfirmar>[0],
) {
  const contexto = await contextoFormulacion(datos, { proporcionReferencia: PROPORCION_REFERENCIA });
  const { validacion, usage } = await validarDocumento({ contexto, documento, proyectoId: datos.proyecto.id, ronda });
  // El documento guardado conserva los vacíos juntos. Solo se sabe que faltan si no hay ninguno.
  const salidas = grupos ?? (documento.vacios.length ? {} : Object.fromEntries(GRUPOS.map((g) => [g.id, grupoDelDocumento(documento, g)])));
  const observaciones = [
    ...validacion.observaciones,
    ...revisarElegibilidadDocumento(datos.proyecto),
    ...revisarFuentes(documento, fuentesConocidas(datos, await obtenerIndice())),
    ...revisarPorConfirmar(salidas),
  ];
  return { validacion: dictamen({ resumen: validacion.resumen, observaciones }), usage, omitidos: contexto.omitidos };
}
