import "server-only";
import { compararMercado, type Serie } from "@/lib/mercado";
import { claveUrl } from "@/lib/url";
import { pesos } from "../domain/pesos";
import type { PrecioPendiente, PreciosEncontrados } from "../domain/propuesta";

type Oferta = PreciosEncontrados["precios"][number] & { evidencia: string | null; serie?: Serie | null };

/** Se conserva la primera referencia válida de cada ítem. Los cálculos van en las observaciones. */
export function referenciasMercado(pendientes: PrecioPendiente[], ofertas: Oferta[]) {
  const precios: Oferta[] = [];
  const observaciones: string[] = [];
  for (const item of pendientes) {
    const candidatas = ofertas.filter((p) => p.id === item.id && p.valor > 0 && Number.isFinite(p.valor));
    const elegida = candidatas[0];
    if (!elegida) continue;
    precios.push(elegida);
    const distintas = new Map<string, Oferta>();
    for (const p of candidatas) {
      const clave = claveUrl(p.url);
      if (!p.evidencia || !clave || distintas.has(clave) || p.incluyeIva !== elegida.incluyeIva) continue;
      distintas.set(clave, p);
    }
    const leidas = [...distintas.values()];
    if (!leidas.length || leidas[0] !== elegida) continue;
    const serie = elegida.serie;
    const meses = leidas.map((p) => p.fecha?.match(/^(20\d\d-(?:0[1-9]|1[0-2]))(?:-\d{2})?$/)?.[1]);
    const mismoMes = meses[0] && meses.every((m) => m === meses[0]);
    const ajustar = serie && meses.every(Boolean) && leidas.every((p) => p.serie === serie);
    const etiqueta = item.nombre + " por " + (item.tipo === "partida" ? item.detalle : "mes");
    if (!ajustar && !mismoMes) {
      if (leidas.length > 1) observaciones.push(`${etiqueta}. Revisa las fechas y el índice aplicable antes de comparar las referencias.`);
      continue;
    }
    if (!ajustar && leidas.length < 2) continue;
    try {
      const { base, resumen, filas } = compararMercado({
        serie: ajustar ? serie : undefined,
        referencias: leidas.map((p, i) => ({ fuente: p.url, valor: p.valor, mes: ajustar ? meses[i] : undefined })),
      });
      if (filas.length === 1 && filas[0].factor === 1) continue;
      const fecha = base ? `a ${base.mes} con ${base.serie} del DANE` : `de ${meses[0]}`;
      const detalle = filas.map((f) =>
        `${new URL(f.fuente).hostname} ${pesos(f.valor)}${f.mes ? " de " + f.mes : ""}${f.atipico ? " (atípico " + f.atipico + ")" : ""}`,
      );
      const resultado = filas.length === 1
        ? `Estimación ${fecha} de ${pesos(filas[0].comparable)}`
        : `Mediana ${fecha} de ${pesos(resumen.mediana)} para ${resumen.n} referencias`;
      observaciones.push(`${etiqueta}. ${resultado}, ${elegida.incluyeIva ? "con" : "sin"} IVA. ${detalle.join(", ")}. Se conserva el precio de la primera fuente.`);
    } catch (error) {
      observaciones.push(`${etiqueta}. No se ajustaron los precios. ${error instanceof Error ? error.message : "Revisa las referencias"}.`);
    }
  }
  return { precios, observaciones };
}
