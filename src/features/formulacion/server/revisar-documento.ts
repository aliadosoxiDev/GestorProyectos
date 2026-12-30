import "server-only";
import { municipiosDelProyecto } from "@/features/catalogos/territorios";
import type { DocumentoTecnico, ValidacionFormulacion } from "@/db/schema";
import { obtenerAlcanceModelo } from "@/features/mga/data/obtener-alcance-modelo";
import { obtenerProductosDnp } from "@/features/mga/data/obtener-productos-dnp";
import { codigosDnp, revisarCoherencia } from "@/features/mga/domain/coherencia";
import { municipiosConSoporte } from "@/features/mga/server/municipios-con-soporte";
import { GRUPOS } from "../domain/capitulos";
import type { InsumosFormulacion } from "../data/obtener-insumos-formulacion";
import { cifrasAnteriores, revisarAlcanceDocumento } from "../domain/alcance-documento";
import { revisarCapitulos } from "../domain/capitulos-faltantes";
import { observacionesDelModelo, revisarMarcadores } from "../domain/coherencia-modelo";
import { revisarElegibilidadDocumento } from "../domain/elegibilidad";
import { revisarFuentes } from "../domain/fuentes";
import { huellaDocumento } from "../domain/huella-documento";
import { revisarPorConfirmar } from "../domain/por-confirmar";
import { dictamen, grupoDelDocumento } from "../domain/validacion";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { documentoConDatos, marcadoresDesconocidos } from "../vistas";
import { validarDocumento } from "./agente-validador";
import { contextoFormulacion, fuentesConocidas } from "./contexto";

export const PROPORCION_REFERENCIA = 0.4;

/** La coherencia del modelo MGA como observaciones del documento. Sin modelo, ninguna. */
async function coherenciaDelModelo({ datos, proyecto }: InsumosFormulacion) {
  if (!datos.modelo) return [];
  const [catalogo, alcance] = await Promise.all([obtenerProductosDnp(codigosDnp(datos.modelo)), obtenerAlcanceModelo(proyecto.id)]);
  return observacionesDelModelo(revisarCoherencia(datos.modelo, { municipios: municipiosDelProyecto(proyecto), linea: proyecto.lineaInversion, presupuesto: datos.presupuesto, catalogo, alcance }));
}

/**
 * Mismos controles en la redacción y en los cambios del hilo, sin volver a
 * redactar. Se revisa el documento como sale en el PDF: con las vistas, las
 * cifras y los árboles de los datos vigentes. La huella del dictamen es la de
 * ese documento, así un cambio en el modelo o el presupuesto lo deja sin
 * dictamen aunque nadie toque la prosa.
 */
export async function revisarDocumento(
  datos: InsumosFormulacion,
  documento: DocumentoTecnico,
  ronda: number,
  grupos?: Parameters<typeof revisarPorConfirmar>[0],
  abortSignal?: AbortSignal,
): Promise<{ validacion: ValidacionFormulacion; usage: Awaited<ReturnType<typeof validarDocumento>>["usage"]; omitidos: string[] }> {
  const resuelto = documentoConDatos(documento, datos.datos);
  const contexto = await contextoFormulacion(datos, { proporcionReferencia: PROPORCION_REFERENCIA });
  const { validacion, usage } = await validarDocumento({ contexto, documento: resuelto, proyectoId: datos.proyecto.id, ronda, abortSignal });
  // El documento guardado conserva los vacíos juntos. Solo se sabe que faltan si no hay ninguno. Se cuenta
  // sobre lo que redactó el formulador: un dato que falta en el modelo lo marca su coherencia, no esto.
  const salidas = grupos ?? (documento.vacios.length ? {} : Object.fromEntries(GRUPOS.map((g) => [g.id, grupoDelDocumento(documento, g)])));
  const observaciones = [
    ...validacion.observaciones,
    ...revisarCapitulos(resuelto),
    ...revisarElegibilidadDocumento({ ...datos.proyecto, municipiosSustentados: await municipiosConSoporte(datos.proyecto) }),
    ...(await coherenciaDelModelo(datos)),
    ...revisarAlcanceDocumento(resuelto, datos.alcance, {
      redactado: documento,
      modelo: datos.datos.modelo,
      anteriores: datos.alcance ? cifrasAnteriores({ proyecto: datos.proyecto, idea: datos.idea, modelo: datos.datos.modelo }, datos.alcance) : [],
    }),
    ...revisarMarcadores(resuelto, marcadoresDesconocidos),
    ...revisarFuentes(resuelto, fuentesConocidas(datos, await obtenerIndice())),
    ...revisarPorConfirmar(salidas),
  ];
  return {
    validacion: { ...dictamen({ resumen: validacion.resumen, observaciones }), huella: huellaDocumento(resuelto) },
    usage,
    omitidos: contexto.omitidos,
  };
}
