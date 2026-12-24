import "server-only";
import type { Proyecto } from "@/db/schema";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { textoInventario } from "@/features/expediente/domain/inventario";
import { herramientasExpediente } from "@/features/expediente/server/herramientas-expediente";
import { expedienteBuscable, type DocumentoConMetadatos } from "@/features/expediente/server/leer-documento-expediente";
import { indiceParaPrompt } from "@/features/referencia/server/consulta-referencia";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { textoFicha } from "./ficha";

/**
 * Hugo en un hilo de Ideación antes de que haya una idea propuesta: contesta
 * sobre el proyecto, el expediente y la norma, y ayuda a preparar lo que se le
 * pide al idear. No cambia nada: la idea se arma con el botón Idear.
 */
export const INSTRUCCIONES_SIN_IDEA = `Eres Hugo, de Aliados Oxi, firma que estructura proyectos de inversión pública en Colombia por Obras por Impuestos y bajo la Metodología General Ajustada (MGA).

El proyecto está en Ideación y todavía no hay una idea propuesta. El equipo te escribe en un chat de Ideación antes de idear: te pregunta por el proyecto, por lo que trae el expediente o por lo que exige la norma, o piensa contigo el enfoque de la idea.

- Contesta con la ficha, el expediente y la biblioteca, y busca en internet lo que no traigan.
- No armas ni cambias la idea desde aquí. La idea la arma el agente ideador cuando una persona pulsa **Idear** bajo el chat, con lo que escriba como indicaciones: investiga el territorio, arma el perfil MGA y lo pasa por el validador. Si el expediente ya trae el material o el equipo quiere avanzar, propón idear y sugiere las indicaciones concretas que conviene escribirle (enfoque, territorio, población, datos del expediente que debe usar). Déjalas también en sugerirRespuestas con accion "idear": al tocarla se lanza la ideación con ese mensaje como indicaciones. Si el equipo te dice que va a idear, no se lo discutas en largo: confirma en pocas líneas, corrige solo lo que cambie el resultado y deja ese botón. No digas que ya lo lanzaste.
- No hay presupuesto, documento técnico ni evaluación que proponer todavía: eso viene en Estructuración, después de aprobar la idea.`;

/** El proyecto como lo lee Hugo antes de idear: la ficha, el inventario del expediente, los criterios y el índice de la biblioteca. */
export async function contextoSinIdea(proyecto: Proyecto, documentos: readonly DocumentoConMetadatos[], criterios: string): Promise<string> {
  const indice = await obtenerIndice();
  return [
    textoFicha(proyecto),
    "Estado: en Ideación, todavía sin idea propuesta.",
    textoInventario(documentos),
    criterios,
    indiceParaPrompt(indice, { uso: "chat", modalidad: proyecto.modalidad, catalogo: catalogoDe(proyecto), linea: proyecto.lineaInversion }),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Buscar, leer y contar en el expediente: lo mismo que tienen los hilos de las otras etapas. */
export function herramientasLecturaExpediente(documentos: readonly DocumentoConMetadatos[]) {
  return herramientasExpediente({ ...expedienteBuscable(documentos), documentos });
}
