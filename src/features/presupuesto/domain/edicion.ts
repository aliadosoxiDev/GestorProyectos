import { z } from "zod";
import type { EquipoCosteado, FuenteCifra, Presupuesto } from "@/db/schema";
import { sustentarContingente } from "./riesgos";
import { usarCotizacion } from "./cotizaciones";
import { esQuitada } from "./conservar-ediciones";

/**
 * Lo que el equipo cambia a mano en el presupuesto: una cifra a la vez, el
 * IVA de un ítem, o un ítem que agrega o quita. Cada cambio deja la cifra con
 * origen `equipo`, así Hugo no la toca al volver a armar
 * (`conservarEdicionesDelEquipo`). Borrar una cifra la deja vacía, y vacía
 * también la conserva: el equipo decidió que no va.
 */

const id = z.string().trim().min(1);
const valor = z.number().finite().nonnegative().nullable();
const fraccion = z.number().finite().min(0).max(1).nullable();
const equipo = z.enum(["gerencia", "interventoria"]);
const texto = (max: number) => z.string().trim().min(1).max(max);

export const edicionCifraSchema = z.discriminatedUnion("campo", [
  z.object({ campo: z.literal("partida_precio"), partidaId: id, valor }),
  z.object({ campo: z.literal("partida_cantidad"), partidaId: id, valor }),
  z.object({ campo: z.literal("integrante_valor"), equipo, integranteId: id, valor }),
  z.object({ campo: z.literal("integrante_meses"), equipo, integranteId: id, valor }),
  z.object({ campo: z.literal("equipo_factor"), equipo, valor }),
  z.object({ campo: z.literal("equipo_administracion"), equipo, valor: fraccion }),
  z.object({ campo: z.literal("equipo_utilidad"), equipo, valor: fraccion }),
  z.object({ campo: z.literal("aiu_administracion"), valor: fraccion }),
  z.object({ campo: z.literal("aiu_imprevistos"), valor: fraccion }),
  z.object({ campo: z.literal("aiu_utilidad"), valor: fraccion }),
  z.object({ campo: z.literal("contingente"), valor: fraccion }),
  z.object({ campo: z.literal("polizas"), valor }),
  z.object({ campo: z.literal("fiducia_valor"), valor }),
  z.object({ campo: z.literal("fiducia_meses"), valor }),
  z.object({ campo: z.literal("partida_iva"), partidaId: id, aplicaIva: z.boolean() }),
  z.object({ campo: z.literal("partida_aiu"), partidaId: id, llevaAiu: z.boolean() }),
  z.object({ campo: z.literal("usar_cotizacion"), partidaId: id, cotizacionId: id }),
  z.object({ campo: z.literal("agregar_partida"), componenteId: id, concepto: texto(300), unidad: texto(40) }),
  z.object({ campo: z.literal("quitar_partida"), partidaId: id }),
  z.object({ campo: z.literal("recuperar_cantidad"), partidaId: id }),
]);

export type EdicionCifra = z.infer<typeof edicionCifraSchema>;

/** Las cifras que llevan un valor (no el IVA ni los ítems que se agregan o quitan). */
export type EdicionValor = Extract<EdicionCifra, { valor: unknown }>;

/**
 * Las cifras que Hugo puede llenar con un estimado: las que pueden quedar
 * vacías. El rubro contingente siempre tiene valor.
 */
export const CAMPOS_ESTIMABLES = [
  "partida_precio",
  "partida_cantidad",
  "aiu_administracion",
  "aiu_imprevistos",
  "aiu_utilidad",
  "integrante_valor",
  "integrante_meses",
  "equipo_factor",
  "equipo_administracion",
  "equipo_utilidad",
  "polizas",
  "fiducia_valor",
  "fiducia_meses",
] as const satisfies readonly EdicionValor["campo"][];

/** Qué parte del AIU cambia cada campo. */
const PARTE_AIU = { aiu_administracion: "administracion", aiu_imprevistos: "imprevistos", aiu_utilidad: "utilidad" } as const;

export type EdicionEstimable = Extract<EdicionValor, { campo: (typeof CAMPOS_ESTIMABLES)[number] }>;

/**
 * El valor y la fuente que tiene hoy la cifra que señala una edición, o null
 * si ya no está. Gerencia, interventoría y fiducia comparten una fuente entre
 * varias cifras: es la que se devuelve.
 */
export function cifraDe(presupuesto: Presupuesto, edicion: EdicionEstimable): { valor: number | null; fuente: FuenteCifra | null } | null {
  switch (edicion.campo) {
    case "partida_precio":
    case "partida_cantidad": {
      const p = presupuesto.componentes.flatMap((c) => c.partidas).find((x) => x.id === edicion.partidaId);
      if (!p) return null;
      return edicion.campo === "partida_precio" ? { valor: p.valorUnitario, fuente: p.fuentePrecio } : { valor: p.cantidad, fuente: p.fuenteCantidad };
    }
    case "integrante_valor":
    case "integrante_meses": {
      const i = presupuesto[edicion.equipo]?.integrantes.find((x) => x.id === edicion.integranteId);
      if (!i) return null;
      return { valor: edicion.campo === "integrante_valor" ? i.valorMensual : i.meses, fuente: i.fuente };
    }
    case "equipo_factor":
    case "equipo_administracion":
    case "equipo_utilidad": {
      const e = presupuesto[edicion.equipo];
      if (!e) return null;
      const valor =
        edicion.campo === "equipo_factor" ? e.factorMultiplicador : edicion.campo === "equipo_administracion" ? e.porcentajeAdministracion : e.porcentajeUtilidad;
      return { valor, fuente: e.fuente };
    }
    case "aiu_administracion":
    case "aiu_imprevistos":
    case "aiu_utilidad":
      return presupuesto.aiu ? { valor: presupuesto.aiu[PARTE_AIU[edicion.campo]], fuente: presupuesto.aiu.fuente } : null;
    case "polizas":
      return presupuesto.polizas ? { valor: presupuesto.polizas.valor, fuente: presupuesto.polizas.fuente } : null;
    case "fiducia_valor":
    case "fiducia_meses": {
      const f = presupuesto.encargoFiduciario;
      if (!f) return null;
      return { valor: edicion.campo === "fiducia_valor" ? f.valorMensual : f.meses, fuente: f.fuente };
    }
  }
}

/**
 * El presupuesto con el cambio aplicado, o null si lo que se quiere cambiar ya
 * no está. Si el contingente sale de la matriz de riesgos, se vuelve a calcular
 * con las cifras nuevas.
 */
export function aplicarEdicion(
  presupuesto: Presupuesto,
  edicion: EdicionCifra,
  fuente: FuenteCifra | null,
  nuevoId: () => string = () => crypto.randomUUID(),
): Presupuesto | null {
  const cambiado = cambiarCifra(presupuesto, edicion, fuente, nuevoId);
  return cambiado && edicion.campo !== "contingente" ? sustentarContingente(cambiado) : cambiado;
}

function cambiarCifra(presupuesto: Presupuesto, edicion: EdicionCifra, fuente: FuenteCifra | null, nuevoId: () => string): Presupuesto | null {
  switch (edicion.campo) {
    case "partida_iva": {
      // El IVA es parte del precio: el precio queda como del equipo, que lo revisó.
      let encontrada = false;
      const componentes = presupuesto.componentes.map((c) => ({
        ...c,
        partidas: c.partidas.map((p) => {
          if (p.id !== edicion.partidaId) return p;
          encontrada = true;
          return { ...p, aplicaIva: edicion.aplicaIva, llevaAiu: false, fuentePrecio: fuente };
        }),
      }));
      return encontrada ? { ...presupuesto, componentes } : null;
    }
    case "partida_aiu":
    case "usar_cotizacion": {
      let encontrada = false;
      const componentes = presupuesto.componentes.map((c) => ({
        ...c,
        partidas: c.partidas.map((p) => {
          if (p.id !== edicion.partidaId) return p;
          if (edicion.campo === "partida_aiu") {
            encontrada = true;
            // El contrato de obra paga IVA sobre la utilidad, no por ítem.
            return { ...p, llevaAiu: edicion.llevaAiu, aplicaIva: edicion.llevaAiu ? false : p.aplicaIva, fuentePrecio: fuente };
          }
          const elegida = p.cotizaciones?.find((q) => q.id === edicion.cotizacionId);
          // El certificado de precios cita la referencia: va el documento, y quién la eligió.
          const conDocumento = elegida && fuente ? { ...fuente, referencia: `${elegida.referencia.replace(/\.+$/, "")}. La eligió ${fuente.referencia ?? "el equipo"}` } : fuente;
          const cambiada = usarCotizacion(p, edicion.cotizacionId, conDocumento, nuevoId);
          encontrada ||= cambiada !== null;
          return cambiada ?? p;
        }),
      }));
      if (!encontrada) return null;
      const aiu = presupuesto.aiu ?? (edicion.campo === "partida_aiu" && edicion.llevaAiu ? { administracion: null, imprevistos: null, utilidad: null, fuente: null } : undefined);
      return { ...presupuesto, componentes, ...(aiu && { aiu }) };
    }
    case "aiu_administracion":
    case "aiu_imprevistos":
    case "aiu_utilidad": {
      const actual = presupuesto.aiu ?? { administracion: null, imprevistos: null, utilidad: null };
      return { ...presupuesto, aiu: { ...actual, [PARTE_AIU[edicion.campo]]: edicion.valor, fuente } };
    }
    case "agregar_partida": {
      if (!presupuesto.componentes.some((c) => c.id === edicion.componenteId)) return null;
      const partida = {
        id: nuevoId(),
        concepto: edicion.concepto,
        unidad: edicion.unidad,
        valorUnitario: null,
        aplicaIva: true,
        flete: 0,
        cantidad: null,
        cantidadEstimada: false,
        // Del equipo desde que nace: al volver a armar se queda aunque Hugo no lo proponga.
        fuentePrecio: fuente,
        fuenteCantidad: fuente,
      };
      // Si el equipo lo había quitado antes con el mismo nombre en este componente, ya no está quitado.
      const quitadas = (presupuesto.quitadas ?? []).filter((q) => !esQuitada(q, edicion.componenteId, partida));
      return {
        ...presupuesto,
        componentes: presupuesto.componentes.map((c) => (c.id === edicion.componenteId ? { ...c, partidas: [...c.partidas, partida] } : c)),
        quitadas,
      };
    }
    case "quitar_partida": {
      const componente = presupuesto.componentes.find((c) => c.partidas.some((p) => p.id === edicion.partidaId));
      const partida = componente?.partidas.find((p) => p.id === edicion.partidaId);
      if (!componente || !partida) return null;
      return {
        ...presupuesto,
        componentes: presupuesto.componentes.map((c) => ({ ...c, partidas: c.partidas.filter((p) => p.id !== partida.id) })),
        quitadas: [...(presupuesto.quitadas ?? []), { id: partida.id, concepto: partida.concepto, componenteId: componente.id }],
      };
    }
    case "recuperar_cantidad": {
      let encontrada = false;
      const componentes = presupuesto.componentes.map((c) => ({
        ...c,
        partidas: c.partidas.map((p) => {
          if (p.id !== edicion.partidaId || !p.cantidadDesplazada) return p;
          encontrada = true;
          const previa = p.cantidadDesplazada;
          // Queda con la fecha de hoy: es posterior al alcance y ya no cede al volver a armar.
          return { ...p, cantidad: previa.cantidad, cantidadEstimada: false, fuenteCantidad: fuente, distribucion: previa.distribucion, cantidadDesplazada: undefined };
        }),
      }));
      return encontrada ? { ...presupuesto, componentes } : null;
    }
    case "partida_precio":
    case "partida_cantidad": {
      let encontrada = false;
      const componentes = presupuesto.componentes.map((c) => ({
        ...c,
        partidas: c.partidas.map((p) => {
          if (p.id !== edicion.partidaId) return p;
          encontrada = true;
          if (edicion.campo === "partida_precio") return { ...p, valorUnitario: edicion.valor, fuentePrecio: fuente };
          return { ...p, cantidad: edicion.valor, cantidadEstimada: false, fuenteCantidad: fuente, cantidadDesplazada: undefined };
        }),
      }));
      return encontrada ? { ...presupuesto, componentes } : null;
    }
    case "integrante_valor":
    case "integrante_meses": {
      const actual = presupuesto[edicion.equipo];
      if (!actual?.integrantes.some((i) => i.id === edicion.integranteId)) return null;
      const integrantes = actual.integrantes.map((i) =>
        i.id !== edicion.integranteId
          ? i
          : edicion.campo === "integrante_valor"
            ? { ...i, valorMensual: edicion.valor, fuente }
            : { ...i, meses: edicion.valor, fuente },
      );
      return { ...presupuesto, [edicion.equipo]: { ...actual, integrantes } };
    }
    case "equipo_factor":
    case "equipo_administracion":
    case "equipo_utilidad": {
      const actual = presupuesto[edicion.equipo];
      if (!actual) return null;
      const cambio: Partial<EquipoCosteado> =
        edicion.campo === "equipo_factor"
          ? { factorMultiplicador: edicion.valor }
          : edicion.campo === "equipo_administracion"
            ? { porcentajeAdministracion: edicion.valor }
            : { porcentajeUtilidad: edicion.valor };
      return { ...presupuesto, [edicion.equipo]: { ...actual, ...cambio, fuente } };
    }
    case "contingente":
      return { ...presupuesto, porcentajeContingente: edicion.valor ?? 0, fuenteContingente: fuente };
    case "polizas":
      return { ...presupuesto, polizas: { valor: edicion.valor, fuente } };
    case "fiducia_valor":
    case "fiducia_meses": {
      const actual = presupuesto.encargoFiduciario ?? { valorMensual: null, meses: null, fuente: null };
      return {
        ...presupuesto,
        encargoFiduciario:
          edicion.campo === "fiducia_valor" ? { ...actual, valorMensual: edicion.valor, fuente } : { ...actual, meses: edicion.valor, fuente },
      };
    }
  }
}
