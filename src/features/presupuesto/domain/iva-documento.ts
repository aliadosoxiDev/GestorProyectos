import type { PartidaPresupuesto, Presupuesto } from "@/db/schema";
import { TARIFA_IVA } from "./calculo";
import { citaDelExpediente } from "./cita-expediente";

/**
 * El presupuesto guarda valores sin IVA y suma el IVA aparte. Hugo lee la
 * cotización y dice el valor sin IVA, y a veces se lo descuenta a precios que
 * ya venían sin él o no se lo descuenta a los que lo traen. Las cotizaciones
 * suelen traer el subtotal, el IVA y el total: con esas tres cifras el código
 * sabe cuál es cuál y lo corrige. Si el documento no las trae, no toca nada.
 */

/** Los números de seis dígitos o más de un texto, con puntos, comas o espacios de miles. */
function cifrasDe(texto: string): number[] {
  const halladas = texto.match(/\d{1,3}(?:[.,' ]\d{3})+(?![\d])|\d{6,}/g) ?? [];
  return halladas.map((c) => Number(c.replace(/\D/g, ""))).filter((n) => n >= 100_000);
}

/**
 * Una oferta que junta bienes con y sin IVA trae en la misma fila el valor, un
 * IVA que no llega al 19 % y el total. Si el ítem lleva cualquiera de los dos
 * valores, o el total con el 19 % descontado, sumarle el 19 % lo daña: queda el total de la fila, sin más IVA.
 */
function totalConIvaMixto(valor: number, texto: string): number | null {
  for (const fila of texto.split("\n")) {
    const cifras = cifrasDe(fila);
    for (let i = 0; i + 2 < cifras.length; i++) {
      const [base, iva, total] = cifras.slice(i, i + 3);
      const mixto = iva / base < TARIFA_IVA - 0.005;
      if (mixto && Math.abs(base + iva - total) <= 1 && [valor, valor * (1 + TARIFA_IVA)].some((v) => [base, total].some((n) => Math.abs(n - v) <= 1))) return total;
    }
  }
  return null;
}

type Correccion = "ya_sin_iva" | "con_iva" | "falta_iva";

/** Qué le pasó al IVA de una suma sin IVA que dio Hugo, según las cifras del documento. Null si no se puede saber o está bien. */
function errorDeIva(suma: number, cifras: readonly number[], partidas: number, sinIva: boolean): Correccion | null {
  // Cada valor viene redondeado al peso.
  const esta = (n: number) => cifras.some((c) => Math.abs(c - n) <= partidas + 1);
  const cuadra = (subtotal: number) => esta(subtotal) && esta(subtotal * TARIFA_IVA) && esta(subtotal * (1 + TARIFA_IVA));
  // El documento le suma el IVA a ese mismo valor: si el ítem dice que no paga, falta.
  if (cuadra(suma)) return sinIva ? "falta_iva" : null;
  if (cuadra(suma * (1 + TARIFA_IVA))) return "ya_sin_iva";
  // Con el IVA ya incluido y sin sumarle otro, el valor está bien.
  if (!sinIva && cuadra(suma / (1 + TARIFA_IVA))) return "con_iva";
  return null;
}

const NOTA: Record<Correccion, string> = {
  ya_sin_iva: "El documento trae este precio sin IVA.",
  con_iva: "El documento trae este precio con IVA y se le descontó.",
  falta_iva: "El documento le suma el IVA a este precio.",
};

export function corregirIvaConDocumentos(
  presupuesto: Presupuesto,
  textos: readonly { nombre: string; texto: string | null }[],
): { presupuesto: Presupuesto; observaciones: string[] } {
  const porCorregir = new Map<string, Correccion>();
  const mixtos = new Map<string, number>();
  const observaciones: string[] = [];
  const conPrecio = presupuesto.componentes
    .flatMap((c) => c.partidas)
    .filter((p) => !p.llevaAiu && p.valorUnitario && p.cantidad && p.fuentePrecio?.origen === "expediente");

  for (const { nombre, texto } of textos) {
    if (!texto) continue;
    const cita = citaDelExpediente([nombre]);
    const propias = conPrecio.filter((p) => !porCorregir.has(p.id) && !mixtos.has(p.id) && cita(p.fuentePrecio?.referencia ?? null));
    if (propias.length === 0) continue;
    for (const p of propias.filter((x) => x.aplicaIva)) {
      const total = totalConIvaMixto(p.valorUnitario!, texto);
      if (total === null) continue;
      mixtos.set(p.id, total);
      observaciones.push(`El precio de "${p.concepto.split(",")[0]}" en ${nombre} junta bienes con y sin IVA. Va con su IVA ya incluido y no se le suma otra vez.`);
    }
    if (propias.every((p) => mixtos.has(p.id))) continue;
    const cifras = cifrasDe(texto);
    const revisar = (grupo: PartidaPresupuesto[]) => errorDeIva(grupo.reduce((s, p) => s + p.valorUnitario! * p.cantidad!, 0), cifras, grupo.reduce((s, p) => s + p.cantidad!, 0), grupo.every((p) => !p.aplicaIva));
    // Primero toda la oferta de cada proveedor, porque un archivo puede traer varias. Si no cuadra, ítem por ítem: puede traer una oferta por bien.
    const ofertas = Map.groupBy(propias.filter((p) => !mixtos.has(p.id)), (p) => p.proveedor ?? "");
    const halladas = [...ofertas.values()].flatMap((oferta) => {
      const juntas = revisar(oferta);
      return oferta.flatMap((p) => { const e = juntas ?? revisar([p]); return e ? [[p, e] as const] : []; });
    });
    for (const [p, error] of halladas) porCorregir.set(p.id, error);
    for (const error of new Set(halladas.map(([, e]) => e))) {
      const items = halladas.filter(([, e]) => e === error).map(([p]) => `"${p.concepto.split(",")[0]}"${p.proveedor ? ` de ${p.proveedor}` : ""}`).join(", ");
      observaciones.push(
        error === "ya_sin_iva"
          ? `Los precios de ${nombre} vienen sin IVA. Se corrigió el valor de ${items}, que tenía el IVA descontado de más.`
          : error === "falta_iva"
            ? `${nombre} le suma el IVA a sus precios. Se marcó con IVA ${items}, que venía sin él.`
            : `Los precios de ${nombre} vienen con IVA. Se descontó del valor de ${items} para no contarlo dos veces.`,
      );
    }
  }
  if (porCorregir.size + mixtos.size === 0) return { presupuesto, observaciones };

  const corregida = (p: PartidaPresupuesto): PartidaPresupuesto => {
    const total = mixtos.get(p.id);
    if (total !== undefined) return { ...p, valorUnitario: total, aplicaIva: false };
    const error = porCorregir.get(p.id);
    if (!error) return p;
    const factor = 1 + TARIFA_IVA;
    return {
      ...p,
      aplicaIva: true,
      valorUnitario: error === "falta_iva" ? p.valorUnitario : Math.round(error === "ya_sin_iva" ? p.valorUnitario! * factor : p.valorUnitario! / factor),
      // La explicación de Hugo describía el valor equivocado: queda solo el documento y su lugar.
      fuentePrecio: { ...p.fuentePrecio!, referencia: `${(p.fuentePrecio!.referencia ?? "").split(":")[0].trim()}. ${NOTA[error]}` },
    };
  };
  return {
    presupuesto: { ...presupuesto, componentes: presupuesto.componentes.map((c) => ({ ...c, partidas: c.partidas.map(corregida) })) },
    observaciones,
  };
}
