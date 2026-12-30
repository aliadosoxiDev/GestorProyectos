import type { ModeloMga } from "@/db/schema/modelos-mga";
import { tipoDeElemento, type OperacionModelo } from "@/features/mga/domain/operaciones";
import type { OperacionDeHugo } from "../schemas";

/** Qué se puede vaciar en cada elemento y con qué operación. */
const VACIABLES: Partial<Record<NonNullable<ReturnType<typeof tipoDeElemento>> | "evaluacion", { op: OperacionModelo["op"]; campos: readonly string[] }>> = {
  causa: { op: "cambiarNodo", campos: ["padreId"] },
  efecto: { op: "cambiarNodo", campos: ["padreId"] },
  sitio: { op: "cambiarSitio", campos: ["codigoOficial", "coordenadas"] },
  participante: { op: "cambiarParticipante", campos: ["papel"] },
  producto: { op: "cambiarProducto", campos: ["objetivoId", "codigoDnp", "unidad", "componenteId"] },
  indicador: { op: "cambiarIndicador", campos: ["codigoDnp", "unidad"] },
  seguimiento: { op: "cambiarSeguimiento", campos: ["codigoDnp", "unidad"] },
  alineacion: { op: "cambiarAlineacion", campos: ["meta"] },
  evaluacion: { op: "evaluacion", campos: ["metodo", "anioInicio", "horizonteAnios", "parametros"] },
};

/**
 * Las operaciones de Hugo como las aplica el modelo. DeepSeek llena con null
 * los campos que no quiere cambiar: pedir los sitios de un producto le quitaba
 * el código, la unidad y el componente. Por eso, en lo que cambia un elemento,
 * null deja el campo como está, y quitarlo se pide aparte con `vaciar`.
 */
export function operacionesDelModelo(pedidas: readonly OperacionDeHugo[], modelo: ModeloMga): { operaciones: OperacionModelo[] } | { error: string } {
  const operaciones: OperacionModelo[] = [];
  for (const pedida of pedidas) {
    if (pedida.op !== "vaciar") {
      const cambia = pedida.op.startsWith("cambiar") || pedida.op === "evaluacion";
      operaciones.push((cambia ? Object.fromEntries(Object.entries(pedida).filter(([, v]) => v !== null)) : pedida) as OperacionModelo);
      continue;
    }
    const { id, campos } = pedida;
    const tipo = id === "evaluacion" ? id : tipoDeElemento(modelo, id);
    if (!tipo) return { error: `No hay nada con el id ${id} en el modelo. Usa los ids del modelo tal como vienen.` };
    const vaciable = VACIABLES[tipo];
    const ajenos = campos.filter((c) => !vaciable?.campos.includes(c));
    if (!vaciable || ajenos.length > 0) {
      return { error: `En [${id}] no se puede vaciar ${ajenos.join(", ")}. ${vaciable ? `Ahí se vacían: ${vaciable.campos.join(", ")}.` : "Para quitar el elemento entero usa quitar."}` };
    }
    operaciones.push({ op: vaciable.op, ...(id !== "evaluacion" && { id }), ...Object.fromEntries(campos.map((c) => [c, null])) } as OperacionModelo);
  }
  return { operaciones };
}
