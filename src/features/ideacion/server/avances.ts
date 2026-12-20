import "server-only";
import { createHash } from "node:crypto";
import type { obtenerInsumosIdeacion } from "../data/obtener-insumos-ideacion";
import { textoDecisiones } from "../domain/preguntas";
import { textoFicha } from "./ficha";
import type { LecturaIdea } from "./lotes";

type Insumos = NonNullable<Awaited<ReturnType<typeof obtenerInsumosIdeacion>>>;
type Plan = LecturaIdea["plan"];

function clave(datos: unknown) {
  return createHash("sha256").update(JSON.stringify(datos)).digest("hex");
}

export function claveInvestigacion({ proyecto, indicaciones, documentos }: Insumos) {
  return clave(["investigacion-v1", textoFicha(proyecto), indicaciones,
    documentos.map((d) => [d.versionId, d.nombre])]);
}

export function consultaLote({ proyecto, indicaciones, respuestas }: Insumos) {
  return [proyecto.nombre, proyecto.departamento, ...proyecto.municipios, proyecto.descripcion,
    indicaciones, textoDecisiones(respuestas)].filter(Boolean).join(" ").slice(0, 6000);
}

// La clave depende de los segmentos concretos, nunca del número de lote.
// Cambiar la versión si cambian los aspectos o la selección de evidencias.
export function claveLote(plan: Plan, lote: Plan["lotes"][number], datos: Insumos, modelo: string) {
  return clave(["lote-v1", consultaLote(datos), modelo,
    lote.map(({ versionId, inicio, fin }) => {
      const f = plan.fuentes.find((fuente) => fuente.versionId === versionId)!;
      return [versionId, inicio, fin, f.huella, f.nombre, f.libro, f.libro ? f.limite : null];
    })]);
}
