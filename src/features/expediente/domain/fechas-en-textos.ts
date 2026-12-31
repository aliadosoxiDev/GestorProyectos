import { fechasEscritas } from "./fechas-dichas";
import { barraDe, fechaLarga, type Barra } from "./lectura-de-cronograma";

/**
 * Las fechas que van en las notas y los títulos de un cronograma corrido. Hugo
 * las escribía antes de saber cómo quedaba cada actividad: puso el fin de la
 * interventoría un mes antes y el de una liquidación tres días después. Ahora
 * escribe {inicio 3.10} o {fin 3.10} y el código pone la fecha.
 */
export type Quedo = { barra: Barra; inicio: number; fin: number };
type Texto = { celda: string; texto: string };

const MARCA = /\{\s*(inicio|fin)\s+([^{}]+?)\s*\}/gi;

/** Cambia cada marca por su fecha. `sinFecha` son las que nombran algo que no está o no tiene barra. */
export function llenarFechas(textos: readonly Texto[], quedaron: readonly Quedo[]): { textos: Texto[]; sinFecha: string[] } {
  const barras = quedaron.map((q) => q.barra);
  const sinFecha: string[] = [];
  const llenos = textos.map((t) => ({
    ...t,
    texto: t.texto.replace(MARCA, (marca, cual: string, actividad: string) => {
      const barra = barraDe(actividad, barras);
      const quedo = quedaron.find((q) => q.barra === barra);
      if (!quedo) {
        sinFecha.push(marca);
        return marca;
      }
      return fechaLarga(cual.toLowerCase() === "inicio" ? quedo.inicio : quedo.fin);
    }),
  }));
  return { textos: llenos, sinFecha: [...new Set(sinFecha)] };
}

const iso = (dia: number) => new Date(dia).toISOString().slice(0, 10);

/** Las fechas de los textos que no son de una actividad, ni las dio el equipo, ni estaban en la hoja. */
export function fechasSinRespaldo(textos: readonly Texto[], quedaron: readonly Quedo[], dichos: ReadonlySet<string>, enLaHoja: string): string[] {
  const deActividades = quedaron.flatMap((q) => [iso(q.inicio), iso(q.fin)]);
  const validas = new Set([...deActividades, ...deActividades.map((d) => d.slice(5)), ...dichos, ...fechasEscritas(enLaHoja).map((f) => f.dia)]);
  return textos.flatMap(({ celda, texto }) => fechasEscritas(texto).filter((f) => !validas.has(f.dia) && !dichos.has(f.dia.slice(-5))).map((f) => `${celda}: «${f.texto}»`));
}
