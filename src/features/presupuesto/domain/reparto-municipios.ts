import { calcularTabla } from "@/features/expediente/domain/calculo-tablas";
import { normalizarNombre } from "@/features/expediente/domain/organizar-expediente";
import { todasEnCeldas } from "@/features/expediente/domain/tablas";

/** La tabla del expediente de donde sale cuánto va a cada municipio, como la señala el modelo. */
export type TablaReparto = { documento: string; columnaMunicipio: string; columnaCantidad: string | null };

/**
 * Cuántas unidades van a cada municipio, contadas en código. El modelo solo
 * dice en qué tabla están: contando él, 66 muebles le daban 66 pero con 9 en
 * un municipio que tiene 11. Vale solo si la suma es la cantidad de la
 * partida: así también se descarta una tabla que no es, o una hoja recortada
 * a la que le faltan sedes. Sin `columnaCantidad` se cuenta una por fila.
 */
export function repartirPorMunicipio(
  documentos: readonly { nombre: string; texto: string | null }[],
  tabla: TablaReparto | null,
  cantidad: number | null,
): { municipio: string; cantidad: number }[] | null {
  if (!tabla || cantidad === null) return null;
  const buscado = normalizarNombre(tabla.documento);
  const texto = documentos.find((d) => normalizarNombre(d.nombre) === buscado)?.texto;
  if (!texto) return null;
  for (const t of todasEnCeldas(texto)) {
    const r = calcularTabla(t, { agruparPor: tabla.columnaMunicipio, sumar: tabla.columnaCantidad ? [tabla.columnaCantidad] : [] });
    if ("error" in r) continue;
    const reparto = (r.grupos ?? [])
      .map((g) => ({ municipio: g.valor, cantidad: g.sumas ? Object.values(g.sumas)[0] : g.filas }))
      .filter((g) => g.cantidad > 0);
    if (reparto.length && reparto.reduce((s, g) => s + g.cantidad, 0) === cantidad) return reparto;
  }
  return null;
}
