import type { ActivoAlcance } from "@/db/schema";
import { claveEncabezado } from "@/lib/libros";
import { porMunicipio, totalesPorComponente, type TotalComponente } from "./alcance";

type Entrega = { municipio: string; items: readonly { codigo: string; cantidad: number }[] };

const cierta = (c: TotalComponente) => c.sinCantidad === 0 && c.porConfirmar === 0;

const textoCantidad = (c: TotalComponente) => {
  const dudas = [c.sinCantidad > 0 && `${c.sinCantidad} sedes sin cantidad`, c.porConfirmar > 0 && `${c.porConfirmar} por confirmar`].filter(Boolean).join(", ");
  return `${c.nombre} ${c.cantidad}${dudas ? ` (${dudas})` : ""}`;
};

/**
 * Compara un pedido por cotizar con el alcance confirmado. Si las cantidades se
 * tomaron de ahí, las de cada ítem deben ser las de un mismo componente en cada
 * municipio pedido. Si las dio el equipo, solo avisa los municipios que no están.
 */
export function cotejarPedido(entregas: readonly Entrega[], activos: readonly ActivoAlcance[], tomadasDelAlcance: boolean): { error: string } | { avisos: string[] } {
  if (activos.length === 0) {
    return tomadasDelAlcance ? { error: "No se cotizó: el alcance confirmado no tiene sedes ni cantidades. Pregúntale al equipo cuántas unidades de qué ítem." } : { avisos: [] };
  }
  const alcance = new Map(porMunicipio(activos).map((m) => [claveEncabezado(m.municipio), { municipio: m.municipio, componentes: totalesPorComponente(m.activos) }]));
  const fuera = [...new Map(entregas.flatMap((e) => (alcance.has(claveEncabezado(e.municipio)) ? [] : [[claveEncabezado(e.municipio), e.municipio] as const]))).values()];
  if (!tomadasDelAlcance) {
    return { avisos: fuera.length > 0 ? [`No están en las sedes del alcance vigente: ${fuera.join(", ")}. Díselo al equipo.`] : [] };
  }
  if (fuera.length > 0) return { error: `No se cotizó: ${fuera.join(", ")} no tiene sedes en el alcance vigente. Quítalo del pedido o pregúntale al equipo.` };

  // Varias entregas en un municipio, una por sede, se suman.
  const pedido = new Map<string, Map<string, number>>();
  for (const e of entregas) {
    for (const { codigo, cantidad } of e.items) {
      const porCodigo = pedido.get(codigo) ?? new Map<string, number>();
      const clave = claveEncabezado(e.municipio);
      porCodigo.set(clave, (porCodigo.get(clave) ?? 0) + cantidad);
      pedido.set(codigo, porCodigo);
    }
  }
  const nombres = totalesPorComponente(activos).map((c) => c.nombre);
  const de = (municipio: string, nombre: string) => alcance.get(municipio)?.componentes.find((c) => claveEncabezado(c.nombre) === claveEncabezado(nombre));
  const avisos: string[] = [];
  for (const [codigo, porCodigo] of pedido) {
    const iguales = nombres.filter((nombre) =>
      [...porCodigo].every(([municipio, cantidad]) => {
        const c = de(municipio, nombre);
        return c !== undefined && cierta(c) && c.cantidad === cantidad;
      }),
    );
    if (iguales.length === 0) {
      const cifras = [...porCodigo.keys()].map((m) => `${alcance.get(m)!.municipio}: ${alcance.get(m)!.componentes.map(textoCantidad).join(", ") || "sin componentes"}`);
      return {
        error: `No se cotizó: las cantidades del ítem ${codigo} no son las de ningún componente confirmado del alcance. El alcance dice ${cifras.join(". ")}. Si el equipo dio una cantidad por sede, manda las_dio_el_equipo. Si no, corrígelas o pregúntale al equipo lo que esté sin cantidad o por confirmar.`,
      };
    }
    // Con más de un componente igual no se sabe cuál es, y no se puede decir qué falta.
    if (iguales.length > 1) continue;
    const faltan = [...alcance].flatMap(([clave, m]) => (!porCodigo.has(clave) && de(clave, iguales[0]) ? [m.municipio] : []));
    if (faltan.length > 0) avisos.push(`El ítem ${codigo} se cotizó como ${iguales[0]}, y el alcance también lo lleva en ${faltan.join(", ")}. Di que la cotización es parcial.`);
  }
  return { avisos };
}
