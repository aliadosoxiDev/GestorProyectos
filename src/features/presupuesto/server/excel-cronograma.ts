import "server-only";
import type { ActividadCronograma, Cronograma } from "@/db/schema";
import { ETAPAS, ETAPAS_CRONOGRAMA } from "../domain/catalogo";
import { finDe, mesDe, resumenCronograma, SEMANAS_EN_PLANTILLA, SEMANAS_POR_MES, type Tramo } from "@/features/presupuesto/domain/cronograma";
import { abrirLibro, agregarRelleno, altoPara, cerrarLibro, letraColumna, rehacerHoja, type Celda, type FilaNueva } from "./hoja-xlsx";

/**
 * El cronograma en la plantilla de Aliados Oxi (`14. Plantilla
 * Cronograma.xlsx`): una fila por actividad con sus semanas pintadas, las
 * cinco secciones de la plantilla y el resumen por meses del pie. Si el
 * proyecto pasa de los 16 meses de la plantilla, se agregan columnas.
 */

const HOJA = "Cronograma";

/** Filas de la plantilla. */
const MOLDE = { titulos: 1, meses: 2, semanas: 3, seccion: 4, actividad: 5, resumen: 63, numerosMes: 64, barraResumen: 65, separador: 66 } as const;

/** Primera columna de semanas (D) y de meses en el resumen. */
const PRIMERA = 3;

/** Colores del ejemplo de la plantilla: gris para las actividades, naranja la gerencia y verde la interventoría. */
const COLORES = { actividad: "44546A", gerencia: "F4B084", interventoria: "A9D08E" } as const;

/** La actividad más larga de una etapa: el contrato de gerencia o el acompañamiento de la interventoría. */
function masLarga(actividades: ActividadCronograma[]) {
  return actividades.reduce<ActividadCronograma | null>((a, b) => (!a || b.semanas > a.semanas ? b : a), null);
}

const textoMeses = (etiqueta: string, tramo: Tramo | null) => `${etiqueta} (${tramo?.meses ?? 0} ${tramo?.meses === 1 ? "MES" : "MESES"})`;

export async function libroCronograma(plantilla: Uint8Array, { cronograma }: { cronograma: Cronograma }) {
  const libro = await abrirLibro(plantilla);

  let estilos = await libro.leer("xl/styles.xml");
  const relleno = {} as Record<keyof typeof COLORES, string>;
  for (const [clave, rgb] of Object.entries(COLORES) as [keyof typeof COLORES, string][]) {
    // El estilo 7 de la plantilla es la celda de semana: solo bordes.
    const r = agregarRelleno(estilos, "7", rgb);
    estilos = r.estilos;
    relleno[clave] = r.estilo;
  }
  libro.zip.file("xl/styles.xml", estilos);

  const fin = Math.max(SEMANAS_EN_PLANTILLA, ...cronograma.actividades.map(finDe));
  const meses = Math.ceil(fin / SEMANAS_POR_MES);
  const semanas = meses * SEMANAS_POR_MES;
  const ultimaSemana = PRIMERA + semanas - 1;
  const hastaColumna = ultimaSemana;

  const filas: FilaNueva[] = [];
  const agregar = (fila: FilaNueva) => filas.push(fila) && filas.length;
  const combinadas = ["A1:A3", "B1:B3", "C1:C3", `D1:${letraColumna(ultimaSemana)}1`];

  agregar({ molde: MOLDE.titulos, conservar: true, hastaColumna });
  const celdasMes: Record<string, Celda> = {};
  const celdasSemana: Record<string, Celda> = {};
  for (let s = 0; s < semanas; s++) {
    const col = letraColumna(PRIMERA + s);
    if (s % SEMANAS_POR_MES === 0) celdasMes[col] = { texto: `MES ${s / SEMANAS_POR_MES}` };
    celdasSemana[col] = { texto: `S${(s % SEMANAS_POR_MES) + 1}` };
  }
  agregar({ molde: MOLDE.meses, celdas: celdasMes, hastaColumna });
  agregar({ molde: MOLDE.semanas, celdas: celdasSemana, hastaColumna });
  for (let mes = 0; mes < meses; mes++) {
    const desde = PRIMERA + mes * SEMANAS_POR_MES;
    combinadas.push(`${letraColumna(desde)}2:${letraColumna(desde + SEMANAS_POR_MES - 1)}2`);
  }

  ETAPAS_CRONOGRAMA.forEach((etapa, i) => {
    const actividades = cronograma.actividades.filter((a) => a.etapa === etapa);
    agregar({ molde: MOLDE.seccion, celdas: { A: { texto: String(i + 1) }, B: { texto: ETAPAS[etapa].toLocaleUpperCase("es-CO") } }, hastaColumna });
    const destacada = etapa === "gerencia" || etapa === "interventoria" ? masLarga(actividades) : null;
    actividades.forEach((a, j) => {
      const color = a === destacada ? relleno[etapa as "gerencia" | "interventoria"] : relleno.actividad;
      const celdas: Record<string, Celda> = {
        A: { texto: `${i + 1}.${j + 1}` },
        B: { texto: a.nombre },
        C: { texto: a.responsable },
      };
      for (let s = a.inicio; s < finDe(a); s++) celdas[letraColumna(PRIMERA + s)] = { estilo: color };
      // La columna B mide 45, pero con la letra pequeña de la plantilla le caben unos 55 caracteres.
      agregar({ molde: MOLDE.actividad, celdas, alto: altoPara([a.nombre], 55), hastaColumna });
    });
  });

  agregar({ molde: null });
  const resumen = resumenCronograma(cronograma);
  const ultimoMes = PRIMERA + meses - 1;
  agregar({ molde: MOLDE.resumen, conservar: true, hastaColumna: ultimoMes });
  const numeros: Record<string, Celda> = {};
  for (let mes = 0; mes < meses; mes++) numeros[letraColumna(PRIMERA + mes)] = { numero: mes };
  agregar({ molde: MOLDE.numerosMes, celdas: numeros, hastaColumna: ultimoMes });

  const barras: [string, Tramo | null, string][] = [
    ["PROYECTO", resumen.proyecto, relleno.actividad],
    ["GERENCIA", resumen.gerencia, relleno.gerencia],
    ["ACTIVIDADES", resumen.actividades, relleno.actividad],
    ["INTERVENTORÍA", resumen.interventoria, relleno.interventoria],
  ];
  barras.forEach(([etiqueta, tramo, color], i) => {
    const celdas: Record<string, Celda> = { C: { texto: textoMeses(etiqueta, tramo) } };
    if (tramo) for (let mes = mesDe(tramo.inicio); mes <= mesDe(tramo.fin - 1); mes++) celdas[letraColumna(PRIMERA + mes)] = { estilo: color };
    agregar({ molde: MOLDE.barraResumen, celdas, hastaColumna: ultimoMes });
    if (i < barras.length - 1) agregar({ molde: MOLDE.separador, hastaColumna: ultimoMes });
  });

  let hoja = rehacerHoja(await libro.hoja(HOJA), filas, combinadas);
  // Las columnas de semana que se agregan toman el ancho de las de la plantilla.
  hoja = hoja.replace(/<col min="5" max="(\d+)"/, (m, max: string) => (Number(max) < ultimaSemana + 1 ? `<col min="5" max="${ultimaSemana + 1}"` : m));
  libro.escribirHoja(HOJA, hoja);
  return cerrarLibro(libro.zip);
}
