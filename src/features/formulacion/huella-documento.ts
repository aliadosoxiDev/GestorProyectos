import { createHash } from "node:crypto";
import type { DocumentoTecnico } from "@/db/schema";

/** JSON con las claves ordenadas: jsonb las reordena al guardar y la huella no debe cambiar por eso. */
function canonico(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (valor && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonico(v)]),
    );
  }
  return valor;
}

/**
 * Identifica el contenido que vio el validador. Si deshacer un cambio deja el
 * documento igual al del último dictamen, ese dictamen se reutiliza en vez de
 * volver a pagar la validación.
 */
export function huellaDocumento(documento: DocumentoTecnico): string {
  return createHash("sha256").update(JSON.stringify(canonico(documento))).digest("hex");
}
