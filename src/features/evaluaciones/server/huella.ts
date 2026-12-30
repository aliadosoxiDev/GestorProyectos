import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Requisito } from "@/db/schema";
import type { DocumentoExpedienteConMetadatos } from "@/db/expediente";
import { muestreoDeterminista, nombreModelo } from "@/lib/ai/models";
import { CORRIDAS_POR_EVALUACION, VERSION_CONSOLIDACION } from "../domain/consolidar";
import { salidaEvaluadorSchema } from "../schemas";
import { contextoEvaluacion, INSTRUCCIONES, seccionAlcance, seccionCriterios, seccionPresupuesto, type EntradaEvaluador } from "./agente-evaluador";

const sha256 = (valor: unknown) => createHash("sha256").update(JSON.stringify(valor)).digest("hex");

/**
 * Lo que no depende del proyecto: el prompt, el esquema de salida, cómo se
 * muestrea y cómo se consolidan las corridas. Cambiar cualquiera de estos
 * invalida todas las huellas, porque el resultado podría ser otro.
 */
const HUELLA_AGENTE = sha256({
  instrucciones: INSTRUCCIONES,
  esquema: z.toJSONSchema(salidaEvaluadorSchema),
  corridas: CORRIDAS_POR_EVALUACION,
  consolidacion: VERSION_CONSOLIDACION,
  muestreo: muestreoDeterminista(),
});

/**
 * Huella de todo lo que entra a una evaluación. Si coincide con la de la
 * última evaluación terminada, volver a evaluar no tiene nada nuevo que leer y
 * solo daría otra muestra del mismo modelo, que puede diferir por azar.
 *
 * La biblioteca entra por lo que recibe el evaluador para este proyecto: cada
 * pieza con el SHA-256 de su archivo, así que una versión nueva de un anexo
 * de la ART, uno que deja de caber o uno que la ART retira cambia la huella.
 * El presupuesto de Estructuración entra por el texto que lee el modelo.
 * Los documentos entran por el SHA-256 del archivo de su versión actual (o,
 * si aún no se conoce, por su ruta y tamaño: una ruta nueva es una subida
 * nueva) y por la versión del extractor, que cambia el texto que lee el modelo.
 */
export async function huellaEvaluacion({
  proyecto,
  requisitos,
  documentos,
  presupuesto,
  criterios,
  alcance,
}: {
  proyecto: EntradaEvaluador["proyecto"];
  requisitos: Requisito[];
  documentos: DocumentoExpedienteConMetadatos[];
  presupuesto: EntradaEvaluador["presupuesto"];
  criterios: EntradaEvaluador["criterios"];
  alcance: EntradaEvaluador["alcance"];
}): Promise<string> {
  const { referencia } = await contextoEvaluacion(proyecto);
  return sha256({
    agente: HUELLA_AGENTE,
    referencia: referencia.piezas.map((p) => [p.id, p.version, p.sha256, p.tokens, p.retirado]),
    modelo: await nombreModelo("evaluador"),
    proyecto: {
      nombre: proyecto.nombre,
      entidad: proyecto.entidad,
      contribuyente: proyecto.contribuyente,
      municipios: proyecto.municipios,
      departamento: proyecto.departamento,
      // Solo si los hay: con un departamento la huella es la misma de siempre y no se repite la evaluación.
      ...(proyecto.otrosTerritorios?.length ? { otrosTerritorios: proyecto.otrosTerritorios } : {}),
      modalidad: proyecto.modalidad,
      opcion: proyecto.opcion,
      fase: proyecto.fase,
      lineaInversion: proyecto.lineaInversion,
      tipoIntervencion: proyecto.tipoIntervencion,
      tipologia: proyecto.tipologia,
      bpin: proyecto.bpin,
      ...(proyecto.idMga ? { idMga: proyecto.idMga } : {}),
    },
    requisitos: requisitos.map((r) => [r.codigo, r.nombre, r.descripcion, r.categoria, r.obligatorio, r.responsable, r.comprobaciones]),
    documentos: documentos.map((d) => [
      d.nombre,
      d.mimeType,
      d.sha256 ?? `${d.storagePath}:${d.tamanoBytes}`,
      d.texto?.version ?? null,
      d.texto?.estado ?? null,
      d.texto?.ficha?.categoria ?? null,
    ]),
    // El texto que lee el modelo: cambia si cambia una cifra, un origen o el cronograma.
    presupuesto: seccionPresupuesto({ proyecto, presupuesto }),
    // Si el equipo aprueba criterios nuevos para la línea, hay algo nuevo que revisar.
    criterios: seccionCriterios({ proyecto, criterios }),
    // Solo si lo hay: sin alcance confirmado la huella es la misma de siempre.
    ...(alcance ? { alcance: seccionAlcance({ alcance }) } : {}),
  });
}
