import type { CotizacionPartida, LineaInversion, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { TARIFA_IVA } from "./calculo";
import { citaDelExpediente } from "./cita-expediente";
import { corregirIvaConDocumentos } from "./iva-documento";
import { pesos } from "./pesos";

/**
 * Cuando el expediente trae varias cotizaciones de un ítem, Hugo dice cuáles
 * hay y si cumplen, y el código usa la más barata que cumple. Las demás
 * quedan en el ítem para que el equipo cambie de proveedor. Decidirlo aquí
 * evita que el mismo expediente dé un presupuesto distinto en cada corrida.
 */

/** Líneas donde el Anexo 1 pide el promedio de al menos tres cotizaciones por ítem. */
const LINEAS_CON_PROMEDIO: ReadonlySet<LineaInversion> = new Set<LineaInversion>(["educacion", "justicia"]);

/** Lo que cuesta de verdad una unidad: dos ofertas solo se comparan con su IVA. */
const conIva = (c: Pick<CotizacionPartida, "valorUnitario" | "aplicaIva">) => c.valorUnitario * (c.aplicaIva ? 1 + TARIFA_IVA : 1);

/** El precio que lleva el ítem, como cotización. Null si no salió de un documento. */
function cotizacionActual(p: PartidaPresupuesto, id: string): CotizacionPartida | null {
  if (!p.valorUnitario || !p.fuentePrecio?.referencia) return null;
  return { id, proveedor: p.proveedor ?? p.fuentePrecio.referencia, valorUnitario: p.valorUnitario, aplicaIva: p.aplicaIva, cumple: true, motivo: null, referencia: p.fuentePrecio.referencia };
}

/** El ítem con una de sus cotizaciones como precio. La que tenía pasa a la lista. */
export function usarCotizacion(p: PartidaPresupuesto, cotizacionId: string, fuente: PartidaPresupuesto["fuentePrecio"], nuevoId: () => string): PartidaPresupuesto | null {
  const elegida = p.cotizaciones?.find((c) => c.id === cotizacionId);
  if (!elegida) return null;
  const anterior = cotizacionActual(p, nuevoId());
  return {
    ...p,
    valorUnitario: elegida.valorUnitario,
    // La obra con AIU paga el IVA sobre la utilidad, no en el ítem.
    aplicaIva: elegida.aplicaIva && !p.llevaAiu,
    proveedor: elegida.proveedor,
    fuentePrecio: fuente,
    cotizaciones: [...p.cotizaciones!.filter((c) => c.id !== cotizacionId), ...(anterior ? [anterior] : [])],
  };
}

/** Corrige el IVA del precio de cada ítem y de sus cotizaciones: sin eso, la más barata puede ser solo la que dieron sin IVA. */
export function corregirIvaDeCotizaciones(presupuesto: Presupuesto, textos: Parameters<typeof corregirIvaConDocumentos>[1]): ReturnType<typeof corregirIvaConDocumentos> {
  const clave = (p: PartidaPresupuesto, c: CotizacionPartida) => `${p.id}/${c.id}`;
  const partidas = presupuesto.componentes.flatMap((c) => c.partidas);
  const sueltas = partidas.flatMap((p) =>
    (p.cotizaciones?.some((c) => c.cumple) ? p.cotizaciones : []).map((c): PartidaPresupuesto => ({
      ...p,
      id: clave(p, c),
      proveedor: c.proveedor,
      valorUnitario: c.valorUnitario,
      aplicaIva: c.aplicaIva,
      fuentePrecio: { origen: "expediente", referencia: c.referencia, fecha: null },
      cotizaciones: undefined,
    })),
  );
  if (sueltas.length === 0) return corregirIvaConDocumentos(presupuesto, textos);
  // El precio del ítem es una de sus cotizaciones: contarlo aparte sumaría dos veces la misma oferta.
  const conLista = new Set(partidas.filter((p) => p.cotizaciones?.some((c) => c.cumple)).map((p) => p.id));
  const aRevisar: Presupuesto = {
    ...presupuesto,
    componentes: [{ id: "", nombre: "", partidas: [...partidas.filter((p) => !conLista.has(p.id)), ...sueltas] }],
  };
  const { presupuesto: revisado, observaciones } = corregirIvaConDocumentos(aRevisar, textos);
  const revisadas = new Map(revisado.componentes[0].partidas.map((p) => [p.id, p]));
  return {
    presupuesto: {
      ...presupuesto,
      componentes: presupuesto.componentes.map((c) => ({
        ...c,
        partidas: c.partidas.map((p) =>
          conLista.has(p.id)
            ? {
                ...p,
                cotizaciones: p.cotizaciones!.map((q) => {
                  const r = revisadas.get(clave(p, q))!;
                  return { ...q, valorUnitario: r.valorUnitario!, aplicaIva: r.aplicaIva, referencia: r.fuentePrecio!.referencia ?? q.referencia };
                }),
              }
            : (revisadas.get(p.id) ?? p),
        ),
      })),
    },
    observaciones,
  };
}

/** Pone en cada ítem la cotización más barata que cumple y deja las demás anotadas. */
export function elegirCotizaciones(presupuesto: Presupuesto, linea: LineaInversion | null): { presupuesto: Presupuesto; observaciones: string[] } {
  const observaciones: string[] = [];
  const elegir = (p: PartidaPresupuesto): PartidaPresupuesto => {
    const lista = p.cotizaciones ?? [];
    if (lista.length === 0) return p;
    const cumplen = lista.filter((c) => c.cumple);
    const nombre = p.concepto.split(",")[0];
    if (cumplen.length === 0) {
      if (p.valorUnitario === null) observaciones.push(`Ninguna cotización de "${nombre}" cubre lo que pide el proyecto. Revísalas en el ítem y elige una, o pide otra.`);
      return p;
    }
    // Con precios iguales queda la primera, para que el resultado no cambie entre corridas.
    const elegida = cumplen.reduce((a, b) => (conIva(b) < conIva(a) ? b : a));
    const otras = lista.filter((c) => c !== elegida);
    if (otras.length > 0) {
      const detalle = otras.map((c) => `${c.proveedor}, ${pesos(conIva(c))}${c.cumple ? "" : ` (no cumple${c.motivo ? `: ${c.motivo.replace(/\.+$/, "")}` : ""})`}`).join(". ");
      const razon = cumplen.length > 1 ? "la más barata que cumple" : "la única que cumple";
      const promedio =
        linea && LINEAS_CON_PROMEDIO.has(linea)
          ? cumplen.length >= 3
            ? ` El Anexo 1 de esta línea pide el promedio de las cotizaciones, que da ${pesos(cumplen.reduce((s, c) => s + conIva(c), 0) / cumplen.length)}. Confirma cuál va.`
            : " El Anexo 1 de esta línea pide el promedio de al menos tres cotizaciones comparables y no las hay."
          : "";
      observaciones.push(`"${nombre}" va con la cotización de ${elegida.proveedor}, ${razon}: ${pesos(conIva(elegida))} con impuestos. También están: ${detalle}. Puedes cambiarla en el ítem.${promedio}`);
    }
    return {
      ...p,
      valorUnitario: elegida.valorUnitario,
      aplicaIva: elegida.aplicaIva && !p.llevaAiu,
      proveedor: elegida.proveedor,
      fuentePrecio: { origen: "expediente", referencia: elegida.referencia, fecha: null },
      cotizaciones: otras.length > 0 ? otras : undefined,
    };
  };
  const elegido = { ...presupuesto, componentes: presupuesto.componentes.map((c) => ({ ...c, partidas: c.partidas.map(elegir) })) };
  return { presupuesto: elegido, observaciones };
}

/** El precio sin IVA, a partir del que trae el documento. Con centavos, para que al sumarle el IVA dé otra vez el impreso. */
export const precioSinIva = (valor: number, iva: "aparte" | "incluido" | "no_paga") => (iva === "incluido" ? Math.round((valor / (1 + TARIFA_IVA)) * 100) / 100 : valor);

/** Las cotizaciones que propuso Hugo y que citan un documento del expediente. */
export function cotizacionesDePropuesta(
  propuestas: readonly { proveedor: string; valorUnitario: number; iva: "aparte" | "incluido" | "no_paga"; diferencia: string | null; alcance: "completo" | "parcial"; referencia: string }[],
  documentos: readonly string[],
  nuevoId: () => string,
): CotizacionPartida[] {
  const delExpediente = citaDelExpediente(documentos);
  return propuestas
    .filter((c) => c.proveedor.trim() && Number.isFinite(c.valorUnitario) && c.valorUnitario > 0 && delExpediente(c.referencia))
    .map((c) => ({ id: nuevoId(), proveedor: c.proveedor.trim(), valorUnitario: precioSinIva(c.valorUnitario, c.iva), aplicaIva: c.iva !== "no_paga", cumple: c.alcance === "completo", motivo: c.alcance === "parcial" ? c.diferencia?.trim() || null : null, referencia: c.referencia.trim() }));
}
