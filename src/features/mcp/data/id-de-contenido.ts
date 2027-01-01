import "server-only";
import { createHash } from "node:crypto";

/** Un UUID que sale del contenido: repetir la misma entrega siempre da el mismo id. */
export function idDeContenido(partes: readonly unknown[]): string {
  const h = createHash("sha256").update(JSON.stringify(partes)).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
