import { z } from "zod";
import type { EventoValorado, MatrizContingente, NivelContingente, SumandoContingente } from "@/db/schema";
import { BASE_MONTO, cantidadValida, EVENTOS_CONTINGENTE, FAMILIAS_CONTINGENTE, IDS_EVENTO, type BaseContingente, type FamiliaContingente } from "./riesgos";

/**
 * Lo que propone Hugo para la matriz del rubro contingente. Las cifras del
 * presupuesto las nombra con un código corto (B1, B2...) en vez de su id: los
 * modelos copian mal los identificadores largos.
 */

const nivel = z.enum(["baja", "media", "alta"]).nullable();

export const propuestaRiesgosSchema = z.object({
  eventos: z
    .array(
      z.object({
        evento: z.enum(IDS_EVENTO),
        tratamiento: z.enum(["no_aplica", "cubierto", "contingente"]),
        probabilidad: nivel.describe("Solo en contingente. null en los demás."),
        impacto: nivel.describe("Solo en contingente. null en los demás."),
        razon: z.string().describe("Una frase. En cubierto, qué lo cubre. En contingente, la condición de este proyecto que motiva el riesgo. Vacía en no_aplica."),
        accion: z.string().describe("Solo en contingente: la acción que lo reduce, en una frase corta. Vacía en los demás."),
        responsable: z.string().describe("Solo en contingente: quién responde por la acción (gerencia, interventoría, proveedor, contribuyente, entidad territorial). Vacía en los demás."),
      }),
    )
    // Sin el mínimo, DeepSeek llegó a responder la matriz vacía.
    .min(IDS_EVENTO.length)
    .describe("Los 18 eventos, uno por cada id."),
  costos: z
    .array(
      z.object({
        familia: z.enum(Object.keys(FAMILIAS_CONTINGENTE) as [FamiliaContingente, ...FamiliaContingente[]]),
        sumandos: z.array(
          z.object({
            base: z.string().describe('Solo el código de la cifra del presupuesto (B1, B2...), sin su nombre, o "MONTO" si el valor lo trae un documento del expediente.'),
            cantidad: z.number().describe("Fracción si la cifra es en pesos (0.08 es 8 %), meses si es por mes, o los pesos si la base es MONTO."),
            supuesto: z.string().describe("El supuesto en una frase, sin repetir la cuenta: el código la escribe."),
            referencia: z.string().nullable().describe("Con MONTO, el nombre exacto del documento del expediente. En los demás, null o el antecedente."),
          }),
        ),
      }),
    )
    .describe("Solo las familias con algún evento a contingente."),
  observaciones: z.array(z.string()).describe("Lo que el equipo debe confirmar de los supuestos. Vacía si nada."),
}).superRefine((p, ctx) => {
  // DeepSeek a veces valora los eventos y olvida los costos. Rechazar la respuesta hace que Inngest la pida otra vez.
  const conCosto = new Set(p.costos.filter((c) => c.sumandos.length > 0).map((c) => c.familia));
  for (const familia of new Set(EVENTOS_CONTINGENTE.filter((e) => e.familia !== "disenos" && p.eventos.some((v) => v.evento === e.id && v.tratamiento === "contingente")).map((e) => e.familia))) {
    if (!conCosto.has(familia)) ctx.addIssue({ code: "custom", path: ["costos"], message: `Falta el costo de la familia ${familia}` });
  }
});

export type PropuestaRiesgos = z.infer<typeof propuestaRiesgosSchema>;

const NIVELES: Record<"baja" | "media" | "alta", NivelContingente> = { baja: 1, media: 2, alta: 3 };

/** Lo más que se le deja al equipo sobre la matriz: el detalle ya está en ella. */
const MAX_OBSERVACIONES = 3;

/**
 * Lo que Hugo le deja dicho al equipo. Si estimó el costo de una familia pero
 * dio sus eventos por cubiertos o sin aplicar, ese costo no entra al
 * contingente (la hoja no lo admite) y el equipo lo tiene que saber.
 */
export function observacionesDeRiesgos(propuesta: PropuestaRiesgos, matriz: MatrizContingente): string[] {
  const incluidas = new Set(matriz.costos.map((c) => c.familia));
  const fuera = [...new Set(propuesta.costos.filter((c) => c.sumandos.length > 0 && !incluidas.has(c.familia)).map((c) => c.familia))];
  return [
    ...fuera.map((f) => `Hugo estimó un costo eventual de ${FAMILIAS_CONTINGENTE[f].nombre}, pero no dejó ningún evento de esa familia a contingente. No se sumó: revisa si esos riesgos de verdad están cubiertos.`),
    ...propuesta.observaciones.slice(0, MAX_OBSERVACIONES),
  ];
}

/** El código corto de cada cifra, como se le muestra a Hugo. */
export const codigoDeBase = (indice: number) => `B${indice + 1}`;

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * La cifra que nombró Hugo. Se le pide el código, pero DeepSeek a veces escribe
 * el nombre («Mes de gerencia») y deja el código en `referencia` o no lo da. El
 * nombre solo vale si es el exacto y de una sola cifra: no se adivina.
 */
function buscarBase(bases: readonly BaseContingente[], { base, referencia }: { base: string; referencia: string | null }): BaseContingente | undefined {
  const nombre = sinTildes(base);
  const iguales = bases.filter((b) => {
    const etiqueta = sinTildes(b.etiqueta);
    return [etiqueta, etiqueta.replace(/^todo el /, ""), etiqueta.replace(/^todo el componente /, "")].includes(nombre);
  });
  if (iguales.length === 1) return iguales[0];
  const numero = (/\bB\s*(\d+)\b/i.exec(base) ?? /^\W*B\s*(\d+)\W*$/i.exec(referencia ?? ""))?.[1];
  return numero ? bases[Number(numero) - 1] : undefined;
}

const frase = (texto: string) => {
  const limpio = texto.trim().replace(/[\s.]*$/, "");
  return limpio ? `${limpio[0].toLocaleUpperCase("es-CO")}${limpio.slice(1)}.` : "";
};

/**
 * La matriz que se guarda. Lo que no cumple el Anexo 7 se descarta y queda
 * por completar: un evento a contingente en ajustes de diseños (tiene rubro
 * propio), una cifra que no existe o un monto sin documento del expediente.
 */
export function matrizDePropuesta(
  propuesta: PropuestaRiesgos,
  { bases, delExpediente }: { bases: readonly BaseContingente[]; delExpediente: (ref: string | null) => boolean },
): MatrizContingente {
  const porId = new Map(propuesta.eventos.map((e) => [e.evento, e]));
  const eventos = EVENTOS_CONTINGENTE.flatMap(({ id, familia }): EventoValorado[] => {
    const e = porId.get(id);
    if (!e || (familia === "disenos" && e.tratamiento === "contingente")) return [];
    if (e.tratamiento === "no_aplica") return [{ id, tratamiento: e.tratamiento, probabilidad: null, impacto: null, razon: "" }];
    if (e.tratamiento === "cubierto") return [{ id, tratamiento: e.tratamiento, probabilidad: null, impacto: null, razon: frase(e.razon) }];
    const responsable = e.responsable.trim() && frase(`Responsable: ${e.responsable.trim()}`);
    return [
      {
        id,
        tratamiento: e.tratamiento,
        probabilidad: e.probabilidad && NIVELES[e.probabilidad],
        impacto: e.impacto && NIVELES[e.impacto],
        razon: [frase(e.razon), frase(e.accion), responsable].filter(Boolean).join(" "),
      },
    ];
  });

  const sumandoValido = (familia: FamiliaContingente, s: PropuestaRiesgos["costos"][number]["sumandos"][number]): SumandoContingente[] => {
    const supuesto = frase(s.supuesto);
    if (/monto/i.test(s.base)) {
      if (!Number.isFinite(s.cantidad) || s.cantidad <= 0 || !delExpediente(s.referencia)) return [];
      return [{ base: BASE_MONTO, cantidad: s.cantidad, supuesto: `${supuesto} Según ${s.referencia!.trim()}` }];
    }
    const base = buscarBase(bases, s);
    if (!base || (base.soloEn && base.soloEn !== familia)) return [];
    // Un modelo que escribe 8 en vez de 0.08.
    const cantidad = base.medida === "pesos" && s.cantidad > 1 ? s.cantidad / 100 : s.cantidad;
    return cantidadValida(base.medida, cantidad) && supuesto ? [{ base: base.clave, cantidad, supuesto }] : [];
  };

  const aContingente = new Set(EVENTOS_CONTINGENTE.filter((e) => eventos.some((v) => v.id === e.id && v.tratamiento === "contingente")).map((e) => e.familia));
  const costos = [...aContingente].map((familia) => {
    const propuestos = propuesta.costos.filter((c) => c.familia === familia).flatMap((c) => c.sumandos);
    const validos = propuestos.flatMap((s) => sumandoValido(familia, s));
    // Con un sumando descartado la familia quedaría corta sin que nadie lo note: se deja por estimar.
    return { familia, sumandos: validos.length === propuestos.length ? validos : [] };
  });
  return { eventos, costos };
}
