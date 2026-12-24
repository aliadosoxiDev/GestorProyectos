import "server-only";
import type { PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { ACUERDO_MARCO, tramosDe } from "@/lib/ai/herramientas/acuerdos-marco";
import { centavos, cotizarSimulador, type CotizacionSimulador, type EntregaPedida } from "@/lib/ai/herramientas/simulador-acuerdo-marco";
import { pesos } from "../domain/pesos";

type Lugar = {
  departamento: string | null;
  /** Municipios de la ficha. */
  municipios: readonly string[];
  /** Municipio de cada sitio del modelo MGA, para las partidas ya repartidas. */
  municipioDeSitio: ReadonlyMap<string, string>;
};
type Reparto = { municipio: string; cantidad: number }[];

const competencia = ({ proveedores: { length: n } }: CotizacionSimulador) => (n === 1 ? "1 proveedor que ofrece todo" : `${n} proveedores que ofrecen todo`);
const SEGMENTO = /^\d+\.\s*/;
const cotizable = (p: PartidaPresupuesto) =>
  !!p.codigoAcuerdo && p.valorUnitario !== null && p.fuentePrecio?.origen === "calculado" && p.cantidad !== null && Number.isInteger(p.cantidad) && p.cantidad > 0;

/** Las cantidades por municipio, si las hay y suman la de la partida. Primero las que el equipo repartió entre sitios. */
function repartoDe(p: PartidaPresupuesto, { municipioDeSitio, municipios }: Lugar): Reparto | null {
  const porSitio = (p.distribucion ?? []).map((d) => ({ municipio: municipioDeSitio.get(d.sitioId) ?? "", cantidad: d.cantidad }));
  for (const filas of [porSitio, p.porMunicipio ?? []]) {
    const completo = filas.length > 0 && filas.every((f) => f.municipio && Number.isInteger(f.cantidad) && f.cantidad > 0);
    if (completo && filas.reduce((t, f) => t + f.cantidad, 0) === p.cantidad) return filas;
  }
  return municipios.length === 1 ? [{ municipio: municipios[0], cantidad: p.cantidad! }] : null;
}

/**
 * Pone en las partidas del Acuerdo Marco Dotaciones Escolares III el precio
 * del simulador de Colombia Compra: por segmento, el del proveedor de menor
 * total entre los que ofrecen el pedido completo, no la mediana de cada ítem.
 * La región es la del departamento, y la nacional solo si allí nadie ofrece todo.
 * Si el precio cambia por zona, el valor unitario es el promedio ponderado.
 * Se cotiza el presupuesto que se va a guardar, con las cantidades del equipo.
 * Lo que no se puede cotizar conserva su precio y queda dicho en las observaciones.
 */
export function cotizarAcuerdoMarco(presupuesto: Presupuesto, lugar: Lugar): { presupuesto: Presupuesto; observaciones: string[] } {
  const partidas = presupuesto.componentes.flatMap((c) => c.partidas);
  const conCodigo = partidas.filter((p) => p.codigoAcuerdo && p.fuentePrecio?.origen === "calculado");
  if (!conCodigo.length) return { presupuesto, observaciones: [] };

  const observaciones: string[] = [];
  const sinCotizar = (nombres: string[], motivo: string) =>
    observaciones.push(`Sin cotizar en el simulador de Colombia Compra: ${nombres.join(", ")}. ${motivo} Se deja el precio de referencia anterior.`);

  const sinCantidad = conCodigo.filter((p) => !cotizable(p));
  if (sinCantidad.length) sinCotizar(sinCantidad.map((p) => p.concepto), "Falta una cantidad entera.");

  const departamento = lugar.departamento ?? undefined;
  const nuevos = new Map<string, Pick<PartidaPresupuesto, "valorUnitario" | "aplicaIva" | "fuentePrecio">>();
  try {
    const ubicados = lugar.municipios.map((m) => tramosDe(m, departamento));
    // Sin reparto, una región sirve solo si cobra lo mismo en todos los municipios: ahí da igual cuántas unidades van a cada uno.
    const uniformes = new Set(
      (ubicados[0]?.tramos ?? []).filter((t) => ubicados.every((u) => u.tramos.some((x) => x.region === t.region && x.zona === t.zona))).map((t) => t.region),
    );
    const pedido: { partida: PartidaPresupuesto; reparto: Reparto; repartida: boolean }[] = [];
    const sinReparto: string[] = [];
    for (const partida of conCodigo.filter(cotizable)) {
      const reparto = repartoDe(partida, lugar);
      if (reparto) pedido.push({ partida, reparto: reparto.map((r) => ({ ...r, municipio: tramosDe(r.municipio, departamento).municipio })), repartida: true });
      else if (uniformes.size) pedido.push({ partida, reparto: [{ municipio: ubicados[0].municipio, cantidad: partida.cantidad! }], repartida: false });
      else sinReparto.push(partida.concepto);
    }
    if (sinReparto.length) sinCotizar(sinReparto, "El precio cambia según el municipio de entrega y falta cuántas unidades van a cada uno.");

    const entregas = new Map<string, EntregaPedida>();
    for (const { partida, reparto } of pedido) {
      for (const { municipio, cantidad } of reparto) {
        const entrega = entregas.get(municipio) ?? { municipio, departamento, lineas: [] };
        entrega.lineas.push({ codigo: partida.codigoAcuerdo!, cantidad });
        entregas.set(municipio, entrega);
      }
    }
    for (const { segmento, cotizaciones, sinOferta } of cotizarSimulador([...entregas.values()])) {
      const codigos = new Set([...cotizaciones.flatMap((c) => c.entregas.flatMap((e) => e.lineas.map((l) => l.codigo)))]);
      const nombre = segmento.replace(SEGMENTO, "");
      const propias = pedido.filter((p) => codigos.has(p.partida.codigoAcuerdo!));
      const [elegida, ...otras] = cotizaciones;
      if (!elegida) {
        const faltan = [...new Set(sinOferta.flatMap((s) => s.itemsSinOferta))];
        observaciones.push(
          `El segmento ${nombre} no se cotizó en el simulador de Colombia Compra: ningún proveedor ofrece todo el pedido${faltan.length ? ` (sin oferta en alguna región: ${faltan.join(", ")})` : ""}. Se dejan los precios de referencia anteriores.`,
        );
        continue;
      }
      // La nacional puede cobrar igual en todos los municipios y la propia no: no se cambia de región por falta de reparto.
      const porRepartir = uniformes.has(elegida.region) ? [] : propias.filter((p) => !p.repartida);
      if (porRepartir.length) {
        sinCotizar(propias.map((p) => p.partida.concepto), `En ${elegida.region} el precio cambia según el municipio y falta cuántas unidades van a cada uno.`);
        continue;
      }
      const precios = new Map(elegida.entregas.flatMap((e) => e.lineas.map((l) => [`${e.municipio}|${l.codigo}`, l.precio] as const)));
      for (const { partida, reparto } of propias) {
        const valor = reparto.reduce((t, r) => t + precios.get(`${r.municipio}|${partida.codigoAcuerdo}`)! * r.cantidad, 0);
        nuevos.set(partida.id, {
          valorUnitario: centavos(valor / partida.cantidad!),
          aplicaIva: true,
          fuentePrecio: {
            origen: "calculado",
            referencia: `Simulador de Dotaciones Escolares III de Colombia Compra Eficiente, ítem ${partida.codigoAcuerdo}, ${elegida.proveedor}, ${elegida.region}`,
            fecha: ACUERDO_MARCO.actualizacion,
          },
        });
      }
      observaciones.push(
        [
          `${nombre} se cotizó con el simulador de Colombia Compra en ${elegida.region}. El menor total es de ${elegida.proveedor}: ${pesos(elegida.total)} con IVA y sin estampillas, entre ${competencia(elegida)}.`,
          ...sinOferta.map((s) => `En ${s.region} ningún proveedor ofrece todo el pedido.`),
          ...otras.map((o) => `En ${o.region} el menor total es ${pesos(o.total)}, entre ${competencia(o)}.`),
          "Si la entidad cobra estampillas, hay que sumarlas.",
        ].join(" "),
      );
    }
  } catch (error) {
    observaciones.push(`No se pudo cotizar en el simulador de Colombia Compra. ${error instanceof Error ? error.message : "Revisa los municipios"}. Se dejan los precios de referencia anteriores.`);
  }
  return {
    presupuesto: {
      ...presupuesto,
      componentes: presupuesto.componentes.map((c) => ({ ...c, partidas: c.partidas.map((p) => ({ ...p, ...nuevos.get(p.id) })) })),
    },
    observaciones,
  };
}
