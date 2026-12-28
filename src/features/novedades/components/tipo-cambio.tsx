import type { TipoCambio } from "../domain/publicaciones";

const TIPOS: Record<TipoCambio, { nombre: string; clase: string }> = {
  nuevo: { nombre: "Nuevo", clase: "text-blue-700 dark:text-azul-claro-marca" },
  mejora: { nombre: "Mejora", clase: "text-emerald-700 dark:text-emerald-400" },
  arreglo: { nombre: "Arreglo", clase: "text-amber-700 dark:text-amber-300" },
};

export function EtiquetaTipo({ tipo }: { tipo: TipoCambio }) {
  const { nombre, clase } = TIPOS[tipo];
  return <span className={`shrink-0 text-xs ${clase}`}>{nombre}</span>;
}
