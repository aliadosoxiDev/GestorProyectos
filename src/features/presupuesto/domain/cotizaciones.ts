import type { CotizacionPartida, LineaInversion, PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { TARIFA_IVA } from "./calculo";
import { citaDelExpediente } from "./cita-expediente";
import { corregirIvaConDocumentos } from "./iva-documento";
import { pesos } from "./pesos";

/**
 * Cuando el expediente trae varias cotizaciones de un ítem, Hugo dice cuáles
 * hay y si cumplen, y el código pone el precio: en educación y justicia, el
 * promedio si cumplen al menos tres proveedores, y en lo demás la más barata.
 * Las otras quedan en el ítem para que el equipo cambie. Decidirlo aquí evita
 * que el mismo expediente dé un presupuesto distinto en cada corrida.
 */

/** Líneas donde el Anexo 1 pide el promedio de al menos tres cotizaciones por ítem. */
const LINEAS_CON_PROMEDIO: ReadonlySet<LineaInversion> = new Set<LineaInversion>(["educacion", "justicia"]);

const MINIMO_PARA_PROMEDIAR = 3;

/** El estudio de mercado trae a Colombia Compra como una columna más, y Hugo la anota como proveedor. */
export const esColombiaCompra = (proveedor: string) => /^(?:(?:precio|valor|tope)\s+(?:de\s+|del\s+)?)?(?:colombia compra|acuerdo marco|cce\b)/i.test(proveedor.trim());

const PROMEDIO = /^Promedio de \d+ cotizaciones/;
/** Si el precio del ítem es el promedio de sus cotizaciones y no el de un proveedor. */
export const esPromedio = (p: Pick<PartidaPresupuesto, "proveedor">) => PROMEDIO.test(p.proveedor ?? "");

/** Lo que cuesta de verdad una unidad: dos ofertas solo se comparan con su IVA. */
export const conIva = (c: Pick<CotizacionPartida, "valorUnitario" | "aplicaIva">) => c.valorUnitario * (c.aplicaIva ? 1 + TARIFA_IVA : 1);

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

/** La oferta más barata de cada proveedor: dos versiones de la misma empresa no son dos cotizaciones. */
function unaPorProveedor(cotizaciones: readonly CotizacionPartida[]): CotizacionPartida[] {
  const porProveedor = new Map<string, CotizacionPartida>();
  for (const c of cotizaciones) {
    const clave = c.proveedor.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/ (s a s|sas|s a|sa|ltda)$/, "");
    const otra = porProveedor.get(clave);
    if (!otra || conIva(c) < conIva(otra)) porProveedor.set(clave, c);
  }
  return [...porProveedor.values()];
}

/**
 * Si al leer un cuadro comparativo se corrieron las columnas. Pasa cuando
 * Colombia Compra no trae precio para un ítem: Hugo le pone el de al lado, y
 * el del último proveedor resulta ser el promedio del cuadro. Se nota porque
 * una cifra es el promedio exacto de las otras.
 */
function esColumnaCorrida(tope: CotizacionPartida, ofertas: readonly CotizacionPartida[]): boolean {
  const esMedia = (c: CotizacionPartida, otras: readonly CotizacionPartida[]) =>
    otras.length >= 2 && Math.abs(c.valorUnitario - otras.reduce((s, o) => s + o.valorUnitario, 0) / otras.length) <= 1;
  return esMedia(tope, ofertas) || ofertas.some((o) => esMedia(o, [tope, ...ofertas.filter((x) => x !== o)]));
}

/** El promedio, sin IVA. Si unas ofertas lo cobran y otras no, se promedia lo que cuestan con él. */
function promediar(cotizaciones: readonly CotizacionPartida[], llevaAiu: boolean): Pick<PartidaPresupuesto, "valorUnitario" | "aplicaIva"> {
  const media = (valores: number[]) => valores.reduce((s, v) => s + v, 0) / valores.length;
  const centavos = (v: number) => Math.round(v * 100) / 100;
  const pagan = cotizaciones.filter((c) => c.aplicaIva).length;
  if (llevaAiu || pagan === 0 || pagan === cotizaciones.length) {
    return { valorUnitario: centavos(media(cotizaciones.map((c) => c.valorUnitario))), aplicaIva: pagan > 0 && !llevaAiu };
  }
  return { valorUnitario: centavos(media(cotizaciones.map(conIva)) / (1 + TARIFA_IVA)), aplicaIva: true };
}

/** Pone en cada ítem el promedio o la cotización más barata que cumple, según la línea, y deja las demás anotadas. */
export function elegirCotizaciones(presupuesto: Presupuesto, linea: LineaInversion | null): { presupuesto: Presupuesto; observaciones: string[] } {
  const observaciones: string[] = [];
  const promedia = !!linea && LINEAS_CON_PROMEDIO.has(linea);
  const elegir = (original: PartidaPresupuesto): PartidaPresupuesto => {
    const todas = original.cotizaciones ?? [];
    if (todas.length === 0) return original;
    const nombre = original.concepto.split(",")[0];
    const topes = todas.filter((c) => esColombiaCompra(c.proveedor));
    // También con las que no cumplen: la cifra corrida puede venir de una de ellas.
    const reales = todas.filter((c) => !esColombiaCompra(c.proveedor));
    const corridos = topes.filter((t) => t.cumple && (esColumnaCorrida(t, reales) || esColumnaCorrida(t, reales.filter((c) => c.cumple))));
    if (corridos.length > 0) {
      observaciones.push(`El precio de Colombia Compra de "${nombre}" no se tomó como tope: sale igual al promedio, o una oferta es el promedio de las otras. Hugo pudo leer otra columna del cuadro comparativo. Revisa los precios de ese ítem.`);
    }
    const comparables = topes.filter((c) => c.cumple && !corridos.includes(c));
    const tope = comparables.length ? comparables.reduce((a, b) => (conIva(b) < conIva(a) ? b : a)) : null;
    if (topes.length > corridos.length && !tope) {
      const motivo = topes.find((c) => !c.cumple)?.motivo?.replace(/\.+$/, "");
      observaciones.push(`El precio de Colombia Compra de "${nombre}" no se tomó como tope${motivo ? `: ${motivo}` : ""}. Revísalo.`);
    }
    // Si el expediente solo trae el precio de Colombia Compra, ese es la referencia que hay.
    const ofertas = todas.filter((c) => !esColombiaCompra(c.proveedor));
    const lista = ofertas.length || original.valorUnitario !== null || !tope ? ofertas : [tope];
    const p: PartidaPresupuesto = {
      ...original,
      cotizaciones: lista.length > 0 ? lista : undefined,
      ...(tope && { topeAcuerdo: { valorUnitario: tope.valorUnitario, aplicaIva: tope.aplicaIva, referencia: tope.referencia } }),
    };
    if (lista.length === 0) return p;
    const cumplen = lista.filter((c) => c.cumple);
    if (cumplen.length === 0) {
      if (p.valorUnitario === null) observaciones.push(`Ninguna cotización de "${nombre}" cubre lo que pide el proyecto. Revísalas en el ítem y elige una, o pide otra.`);
      return p;
    }
    const proveedores = unaPorProveedor(cumplen);
    if (promedia && proveedores.length >= MINIMO_PARA_PROMEDIAR) {
      const promedio = promediar(proveedores, !!p.llevaAiu);
      const titulo = `Promedio de ${proveedores.length} cotizaciones`;
      const fuera = lista.filter((c) => !c.cumple).map((c) => `${c.proveedor}${c.motivo ? ` (${c.motivo.replace(/\.+$/, "")})` : ""}`);
      observaciones.push(
        `"${nombre}" va con el promedio de ${proveedores.length} cotizaciones, como pide el Anexo 1 de esta línea: ${pesos(proveedores.reduce((s, c) => s + conIva(c), 0) / proveedores.length)} con impuestos. Son ${proveedores.map((c) => `${c.proveedor}, ${pesos(conIva(c))}`).join(". ")}.${fuera.length ? ` No entran porque no cumplen: ${fuera.join(", ")}.` : ""} Puedes elegir una en el ítem.`,
      );
      return {
        ...p,
        ...promedio,
        proveedor: titulo,
        fuentePrecio: { origen: "expediente", referencia: `${titulo}: ${[...new Set(proveedores.map((c) => c.referencia.replace(/\.+$/, "")))].join(". ")}`, fecha: null },
      };
    }
    // Con precios iguales queda la primera, para que el resultado no cambie entre corridas.
    const elegida = cumplen.reduce((a, b) => (conIva(b) < conIva(a) ? b : a));
    const otras = lista.filter((c) => c !== elegida);
    if (otras.length > 0) {
      const detalle = otras.map((c) => `${c.proveedor}, ${pesos(conIva(c))}${c.cumple ? "" : ` (no cumple${c.motivo ? `: ${c.motivo.replace(/\.+$/, "")}` : ""})`}`).join(". ");
      const razon = cumplen.length > 1 ? "la más barata que cumple" : "la única que cumple";
      const promedio = promedia ? " El Anexo 1 de esta línea pide el promedio de al menos tres cotizaciones comparables y no las hay." : "";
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
