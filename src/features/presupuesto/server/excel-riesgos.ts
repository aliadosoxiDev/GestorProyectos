import "server-only";
import type { LineaInversion, NivelContingente, Presupuesto, Proyecto } from "@/db/schema";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { escribirXlsx, type AltoFila, type EscrituraCelda, type ValorFormula } from "@/lib/documentos/escribir-xlsx";
import { eventoCompleto, EVENTOS_CONTINGENTE, FAMILIAS_CONTINGENTE, nivelDe, resultadoContingente, TRATAMIENTOS } from "../domain/riesgos";

/**
 * El Anexo 7 de OXI-R (matriz de riesgos y rubro contingente) lleno. Solo se
 * escriben las celdas amarillas. Las fórmulas se quedan y llevan además su
 * valor ya calculado, porque la vista protegida de Excel no recalcula.
 */

const HOJA = "Matriz contingente";

/** La casilla de Sí o No de cada línea de inversión. Vivienda (D11) no es una línea de la app. */
const CASILLA_LINEA: Partial<Record<LineaInversion, string>> = {
  educacion: "D12",
  salud: "D13",
  agua_saneamiento: "D14",
  energia: "D15",
  transporte: "H11",
  tic: "H12",
  bienes_publicos_rurales: "H13",
  deporte: "H14",
  cambio_climatico: "H15",
};

const PROBABILIDAD: Record<NivelContingente, string> = { 1: "Baja", 2: "Media", 3: "Alta" };
const IMPACTO: Record<NivelContingente, string> = { 1: "Bajo", 2: "Medio", 3: "Alto" };

/** Caracteres que caben por línea en la razón (columna G) y en el detalle del costo (E a H unidas), con holgura. */
const POR_LINEA = { razon: 42, detalle: 82 };
const PUNTOS_POR_LINEA = 14;

/** Lo que ocupa un texto. Las filas del anexo tienen alto fijo y sin esto se corta. */
const altoDe = (texto: string, porLinea: number) => (Math.ceil(texto.length / porLinea) + 1) * PUNTOS_POR_LINEA;

type Datos = {
  proyecto: Pick<Proyecto, "nombre" | "municipios" | "opcion" | "lineaInversion">;
  presupuesto: Presupuesto;
  /** AAAA-MM-DD. */
  fecha: string;
};

export async function libroRiesgos(plantilla: Uint8Array, { proyecto, presupuesto, fecha }: Datos) {
  const resultado = resultadoContingente(presupuesto);
  if (!resultado) throw new Error("El presupuesto no tiene matriz de riesgos");
  const escrituras: EscrituraCelda[] = [];
  const calculados: ValorFormula[] = [];
  const altos: AltoFila[] = [];
  const escribir = (celda: string, valor: string | number) => escrituras.push({ hoja: HOJA, celda, valor: String(valor) });
  const calcular = (celda: string, valor: string | number) => calculados.push({ hoja: HOJA, celda, valor });

  escribir("C5", proyecto.nombre);
  if (proyecto.municipios.length > 0) escribir("C6", proyecto.municipios.join(", "));
  if (proyecto.opcion) escribir("H6", OPCIONES_VINCULACION[proyecto.opcion].nombre);
  escribir("H7", fecha.split("-").reverse().join("/"));
  if (resultado.sinContingente !== null) escribir("C8", resultado.sinContingente);

  if (proyecto.lineaInversion) {
    const propia = CASILLA_LINEA[proyecto.lineaInversion];
    for (const casilla of ["D11", ...Object.values(CASILLA_LINEA)]) escribir(casilla, casilla === propia ? "Sí" : "No");
  }

  const valorados = new Map(presupuesto.riesgos!.eventos.map((e) => [e.id, e]));
  for (const { id, fila } of EVENTOS_CONTINGENTE) {
    const e = valorados.get(id);
    if (!e) continue;
    escribir(`D${fila}`, TRATAMIENTOS[e.tratamiento]);
    if (e.probabilidad) escribir(`E${fila}`, PROBABILIDAD[e.probabilidad]);
    if (e.impacto) escribir(`F${fila}`, IMPACTO[e.impacto]);
    if (e.razon) {
      escribir(`G${fila}`, e.razon);
      altos.push({ hoja: HOJA, fila, alto: altoDe(e.razon, POR_LINEA.razon) });
    }
    calcular(
      `H${fila}`,
      e.tratamiento === "no_aplica"
        ? "NO APLICA"
        : !eventoCompleto(e)
          ? e.tratamiento === "cubierto" ? "FALTA RAZÓN" : "COMPLETAR"
          : e.tratamiento === "cubierto" ? "CUBIERTO" : nivelDe(e.probabilidad!, e.impacto!),
    );
  }
  for (const { familia, valor, detalle } of resultado.familias) {
    const { fila } = FAMILIAS_CONTINGENTE[familia];
    if (valor) escribir(`D${fila}`, valor);
    if (detalle) {
      escribir(`E${fila}`, detalle);
      altos.push({ hoja: HOJA, fila, alto: altoDe(detalle, POR_LINEA.detalle) });
    }
  }

  if (resultado.total !== null) calcular("D61", resultado.total);
  if (resultado.porcentaje !== null) {
    calcular("G18", resultado.porcentaje);
    calcular("C19", resultado.total!);
    calcular(
      "B20",
      resultado.porcentaje > 1
        ? "REVISAR: el escenario estimado supera el presupuesto base."
        : "Estimación indicativa. Su revisión y aprobación corresponden al mecanismo.",
    );
  } else if (resultado.sinContingente !== null) {
    calcular("B20", "Complete el tratamiento y los datos de los eventos que correspondan.");
  }
  return escribirXlsx(plantilla, escrituras, calculados, altos);
}
