import "server-only";
import { createHash } from "node:crypto";
import type { obtenerInsumosIdeacion } from "../data/obtener-insumos-ideacion";
import { textoFicha } from "./ficha";

type Insumos = NonNullable<Awaited<ReturnType<typeof obtenerInsumosIdeacion>>>;

function clave(datos: unknown) {
  return createHash("sha256").update(JSON.stringify(datos)).digest("hex");
}

export function claveInvestigacion({ proyecto, indicaciones, documentos }: Insumos) {
  return clave(["investigacion-v1", textoFicha(proyecto), indicaciones,
    documentos.map((d) => [d.versionId, d.nombre])]);
}
