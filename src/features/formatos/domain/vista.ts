import type { FormatoLlenado } from "@/db/schema";
import { FORMATOS, type FormatoDiferido, type formatosDelProyecto, type IdFormato } from "./catalogo";

type Plan = ReturnType<typeof formatosDelProyecto>;

/** Un formato por llenar. `error` es el del último intento, si se pidió antes de su momento y falló. */
export type FormatoPorLlenar = FormatoDiferido & { error?: string | null };

/**
 * Separa lo que Hugo ya llenó o está llenando de lo que queda para después.
 * Un intento fallido de un formato que todavía no toca no es algo que atender:
 * vuelve a la lista de los que siguen, con su error. Un formato al que ya le
 * toca y no está en la lista (p. ej. se acaba de elegir la opción) se ofrece.
 * Uno que el equipo ya trajo al expediente solo sale entre los llenados si
 * también hay uno de Hugo.
 */
export function vistaFormatos<F extends Pick<FormatoLlenado, "formato" | "estado" | "error"> & { documento: unknown }>(filas: readonly F[], plan: Plan) {
  const esperan = new Set<string>([...plan.diferidos.flatMap((d) => d.formato ?? []), ...plan.enExpediente.map((e) => e.formato)]);
  const formatos = filas.filter((f) => f.estado === "pendiente" || f.estado === "llenando" || f.documento !== null || !esperan.has(f.formato));
  const visibles = new Set(formatos.map((f) => f.formato));
  const errores = new Map(filas.filter((f) => f.estado === "fallido" && !visibles.has(f.formato)).map((f) => [f.formato, f.error]));

  // Sin ninguna fila, el llenado general los pide todos: no se ofrecen uno por uno.
  const sinPedir: FormatoPorLlenar[] =
    formatos.length === 0
      ? []
      : plan.formatos
          .filter((f) => !visibles.has(f.id))
          .map((f) => ({ nombre: f.nombre, motivo: "Ya se puede llenar con lo que tiene el proyecto.", formato: f.id as IdFormato }));
  const diferidos: FormatoPorLlenar[] = plan.diferidos
    .filter((d) => !d.formato || !visibles.has(d.formato))
    .map((d) => (d.formato && errores.has(d.formato) ? { ...d, error: errores.get(d.formato) ?? "Error desconocido" } : d));

  const enExpediente = plan.enExpediente.filter((e) => !visibles.has(e.formato));

  return { formatos, diferidos: [...sinPedir, ...diferidos], enExpediente, porLlenar: plan.formatos.length > 0 };
}

export const nombreFormato = (id: string) => FORMATOS[id as IdFormato]?.nombre ?? id;
