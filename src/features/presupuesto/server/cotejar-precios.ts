import "server-only";
import type { Serie } from "@/lib/mercado";
import type { Fragmento } from "@/lib/ai/herramientas/lectura-web";
import type { PreciosEncontrados } from "../domain/propuesta";

type PrecioLeido = PreciosEncontrados["precios"][number] & { evidencia: string | null; serie?: Serie | null };

/** El monto debe aparecer completo en el fragmento, antes de descontar el IVA. */
export function cotejarPrecios(precios: PrecioLeido[], lecturas: Map<string, Fragmento[]>, nativas: Set<string>) {
  return precios.flatMap((precio) => {
    const fragmentos = lecturas.get(precio.url);
    if (!fragmentos) return !precio.evidencia && nativas.has(precio.url) ? [precio] : [];
    const fragmento = fragmentos.find((f) => f.evidencia === precio.evidencia);
    if (!fragmento || fragmento.soloReferencia) return [];
    const montos = fragmento.texto.match(/\d+(?:[.,]\d+)*/g) ?? [];
    const aparece = montos.some((monto) => {
      if (!/^\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?$/.test(monto)) return false;
      const decimal = monto.match(/[.,](\d{1,2})$/);
      const entero = decimal ? monto.slice(0, -decimal[0].length) : monto;
      return Number(entero.replace(/[.,]/g, "") + "." + (decimal?.[1] ?? "0")) === precio.valor;
    });
    if (!aparece) return [];
    const url = new URL(precio.url);
    if (fragmento.pagina) url.hash = "page=" + fragmento.pagina;
    return [{ ...precio, url: url.href }];
  });
}
