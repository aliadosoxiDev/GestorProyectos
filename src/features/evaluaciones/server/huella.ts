import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Requisito } from "@/db/schema";
import { INDICE } from "@/features/referencia/server/referencia";
import type { DocumentoConTexto } from "@/features/proyectos/server/textos-expediente";
import { muestreoDeterminista, nombreModelo } from "@/lib/ai/models";
import { CORRIDAS_POR_EVALUACION, VERSION_CONSOLIDACION } from "../domain/consolidar";
import { salidaEvaluadorSchema } from "../schemas";
import { INSTRUCCIONES, seccionCriterios, seccionPresupuesto, type EntradaEvaluador } from "./agente-evaluador";

const sha256 = (valor: unknown) => createHash("sha256").update(JSON.stringify(valor)).digest("hex");

/**
 * Lo que no depende del proyecto: el prompt, el esquema de salida, la
 * biblioteca de referencia, cómo se muestrea y cómo se consolidan las corridas. Cambiar cualquiera de estos
 * invalida todas las huellas, porque el resultado podría ser otro.
 */
const HUELLA_AGENTE = sha256({
  instrucciones: INSTRUCCIONES,
  esquema: z.toJSONSchema(salidaEvaluadorSchema),
  referencia: INDICE,
  corridas: CORRIDAS_POR_EVALUACION,
  consolidacion: VERSION_CONSOLIDACION,
  muestreo: muestreoDeterminista(),
});

/**
 * Huella de todo lo que entra a una evaluación. Si coincide con la de la
 * última evaluación terminada, volver a evaluar no tiene nada nuevo que leer y
 * solo daría otra muestra del mismo modelo, que puede diferir por azar.
 *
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
}: {
  proyecto: EntradaEvaluador["proyecto"];
  requisitos: Requisito[];
  documentos: DocumentoConTexto[];
  presupuesto: EntradaEvaluador["presupuesto"];
  criterios: EntradaEvaluador["criterios"];
}): Promise<string> {
  return sha256({
    agente: HUELLA_AGENTE,
    modelo: await nombreModelo("evaluador"),
    proyecto: {
      nombre: proyecto.nombre,
      entidad: proyecto.entidad,
      contribuyente: proyecto.contribuyente,
      municipios: proyecto.municipios,
      departamento: proyecto.departamento,
      modalidad: proyecto.modalidad,
      opcion: proyecto.opcion,
      fase: proyecto.fase,
      lineaInversion: proyecto.lineaInversion,
      tipoIntervencion: proyecto.tipoIntervencion,
      tipologia: proyecto.tipologia,
      bpin: proyecto.bpin,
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
  });
}
