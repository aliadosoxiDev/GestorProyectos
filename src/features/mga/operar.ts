import type { ModeloMga } from "@/db/schema/modelos-mga";
import { aplicarOperacionesModelo, type AutoriaCambio, type OperacionModelo, type ResultadoOperaciones } from "./domain/operaciones";
import { modeloMgaSchema } from "./schemas";

/**
 * Aplica operaciones al modelo y valida el resultado con su esquema, como
 * `guardarModeloMga`: lo usan Hugo, cuyos cambios se guardan con su respuesta,
 * y el panel. Si algo no cumple, devuelve el error y no cambia nada.
 */
export function operarModelo(modelo: ModeloMga, operaciones: readonly OperacionModelo[], autoria: AutoriaCambio): ResultadoOperaciones {
  const resultado = aplicarOperacionesModelo(modelo, operaciones, autoria);
  if ("error" in resultado) return resultado;
  const valido = modeloMgaSchema.safeParse(resultado.modelo);
  if (!valido.success) {
    return { error: `El modelo no quedaría válido: ${valido.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(". ")}. No se cambió nada.` };
  }
  return { ...resultado, modelo: valido.data };
}
