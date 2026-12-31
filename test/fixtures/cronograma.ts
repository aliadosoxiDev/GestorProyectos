/** Un cronograma por semanas como los del equipo, con las celdas que lee `hojasConColor`. */
const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

type Actividad = { codigo: string; actividad: string; barra: [number, number] | null; inicio?: string; fin?: string };

const celda = (texto = "", color: string | null = null) => ({ texto, color });

/** `barra` son la primera y la última casilla pintadas, desde 0. Cada mes tiene cuatro, o una con `porMes`. Con `marca` van con X y sin color. */
export function cronograma(nombre: string, desde: { ano: number; mes: number }, actividades: readonly Actividad[], { meses = 17, fondo = null, porMes = 4, marca = "" }: { meses?: number; fondo?: string | null; porMes?: 1 | 4; marca?: string } = {}) {
  const rotulo = (i: number) => {
    const m = desde.mes + i;
    return `MES ${i} (${MESES[m % 12]}/${String(desde.ano + Math.floor(m / 12)).slice(2)})`;
  };
  const semanas = Array.from({ length: meses * porMes }, (_, i) => i);
  return {
    nombre,
    filas: [
      [celda("ITEM"), celda("ACTIVIDAD"), celda("RESPONSABLE"), celda("INICIO"), celda("FIN"), ...semanas.map((i) => celda(i % porMes ? "" : rotulo(i / porMes)))],
      [...Array.from({ length: 5 }, () => celda()), ...semanas.map((i) => celda(porMes === 1 ? "" : `S${(i % 4) + 1}`))],
      [celda("1"), celda("PREPARACIÓN"), celda(), celda(), celda(), ...semanas.map(() => celda("", "D9D9D9"))],
      ...actividades.map((a) => [
        celda(a.codigo), celda(a.actividad), celda("Gerencia"), celda(a.inicio), celda(a.fin),
        ...semanas.map((i) => (a.barra && i >= a.barra[0] && i <= a.barra[1] ? celda(marca, marca ? fondo : "44546A") : celda("", fondo))),
      ]),
    ],
  };
}

export const hojaDeTexto = (nombre: string, encabezados: readonly string[]) => ({ nombre, filas: [encabezados.map((t) => celda(t)), encabezados.map(() => celda("dato"))] });
