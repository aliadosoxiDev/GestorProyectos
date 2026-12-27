import type { BloqueDocumento, Cronograma, Presupuesto } from "@/db/schema";
import { aiuIncompleto, calcularPresupuesto, directosIncompletos, equipoIncompleto, partidaIncompleta, presupuestoIncompleto, TARIFA_GMF } from "@/features/presupuesto/domain/calculo";
import { ETAPAS, ETAPAS_CRONOGRAMA } from "@/features/presupuesto/domain/catalogo";
import { finDe, mesDe, SEMANAS_POR_MES } from "@/features/presupuesto/domain/cronograma";
import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import { duracionDelCronograma, plural } from "@/features/presupuesto/texto-agentes";

/**
 * Las tablas del presupuesto y el cronograma de Estructuración en el
 * documento técnico. Las cifras no las copia el modelo: son las vistas
 * `presupuesto` y `cronograma` (ver `vistas.ts`), así el documento dice lo
 * mismo que el Excel que se radica.
 */

/** La fuente de las tablas que pone el código. Contiene "Elaboración propia" para `revisarFuentes`. */
export const FUENTE_ESTRUCTURACION = "Elaboración propia con el presupuesto y el cronograma de Estructuración";

const POR_CONFIRMAR = "Por confirmar";

const negrita = (texto: string) => `**${texto}**`;

/** Ítems a los que les falta el precio o la cantidad. */
export const partidasIncompletas = (presupuesto: Presupuesto) => presupuesto.componentes.flatMap((c) => c.partidas.filter(partidaIncompleta));

/**
 * Las dos tablas del capítulo de presupuesto: los costos directos por
 * componente y la estructura de costos hasta el total. Un valor al que le
 * falta una cifra va como por confirmar, igual que el total y las
 * participaciones, que sin él no son ciertos.
 */
export function tablasPresupuesto(presupuesto: Presupuesto): BloqueDocumento[] {
  const calculado = calcularPresupuesto(presupuesto);
  const componenteIncompleto = presupuesto.componentes.map((c) => c.partidas.some(partidaIncompleta));
  const sinDirectos = directosIncompletos(presupuesto);

  type Fila = { concepto: string; valor: number; incompleto: boolean };
  const transversales: Fila[] = [
    ...(presupuesto.gerencia && calculado.gerencia
      ? [{ concepto: "Gerencia del proyecto", valor: calculado.gerencia.total, incompleto: equipoIncompleto(presupuesto.gerencia) }]
      : []),
    ...(presupuesto.interventoria && calculado.interventoria
      ? [{ concepto: "Interventoría", valor: calculado.interventoria.total, incompleto: equipoIncompleto(presupuesto.interventoria) }]
      : []),
    ...(presupuesto.polizas ? [{ concepto: "Pólizas", valor: calculado.polizas.total, incompleto: presupuesto.polizas.valor === null }] : []),
    ...(presupuesto.encargoFiduciario
      ? [
          {
            concepto: "Encargo fiduciario",
            valor: calculado.encargoFiduciario,
            incompleto: presupuesto.encargoFiduciario.valorMensual === null || presupuesto.encargoFiduciario.meses === null,
          },
        ]
      : []),
    {
      concepto: `Rubro contingente (${porcentaje(presupuesto.porcentajeContingente)} de los costos directos)`,
      valor: calculado.contingente,
      incompleto: sinDirectos,
    },
  ];
  const totalIncompleto = presupuestoIncompleto(presupuesto);

  const valor = (f: Pick<Fila, "valor" | "incompleto">) => (f.incompleto ? POR_CONFIRMAR : pesos(f.valor));
  const participacion = (f: Pick<Fila, "valor" | "incompleto">) =>
    totalIncompleto || f.incompleto || calculado.total === 0 ? POR_CONFIRMAR : porcentaje(f.valor / calculado.total);
  const fila = (f: Fila, resaltar = false) => {
    const celdas = [f.concepto, valor(f), participacion(f)];
    return resaltar ? celdas.map(negrita) : celdas;
  };

  const directos: Fila = { concepto: "Total costos directos", valor: calculado.costosDirectos, incompleto: sinDirectos };
  const total: Fila = { concepto: "Valor total del proyecto", valor: calculado.total, incompleto: totalIncompleto };

  return [
    {
      tipo: "tabla",
      titulo: "Costos directos por componente",
      columnas: ["Componente", "Valor", "Participación en el total"],
      filas: [
        ...presupuesto.componentes.map((c, k) =>
          fila({ concepto: c.nombre, valor: calculado.componentes[k].subtotal, incompleto: componenteIncompleto[k] }),
        ),
        ...(calculado.aiu
          ? [
              fila({
                concepto: "Administración, imprevistos y utilidad de la obra (AIU), con el IVA de la utilidad",
                valor: calculado.aiu.total,
                incompleto: sinDirectos || aiuIncompleto(presupuesto),
              }),
            ]
          : []),
        fila(directos, true),
      ],
      fuente: FUENTE_ESTRUCTURACION,
    },
    {
      tipo: "tabla",
      titulo: "Estructura de costos del proyecto",
      columnas: ["Concepto", "Valor", "Participación en el total"],
      filas: [
        fila({ ...directos, concepto: "Costos directos" }),
        ...transversales.map((f) => fila(f)),
        fila({
          concepto: `Gastos financieros (${porcentaje(TARIFA_GMF)} del subtotal)`,
          valor: calculado.gmf,
          incompleto: totalIncompleto,
        }),
        fila(total, true),
      ],
      fuente: FUENTE_ESTRUCTURACION,
    },
  ];
}

/** Duración de una actividad en meses si son completos, si no en semanas. */
const duracion = (semanas: number) =>
  semanas % SEMANAS_POR_MES === 0 ? plural(semanas / SEMANAS_POR_MES, "mes", "meses") : plural(semanas, "semana", "semanas");

const rangoMeses = (inicio: number, fin: number) => {
  const [desde, hasta] = [mesDe(inicio), mesDe(fin - 1)];
  return desde === hasta ? `Mes ${desde}` : `Mes ${desde} a ${hasta}`;
};

/**
 * La tabla del capítulo de cronograma: cada actividad con su etapa, su
 * responsable, los meses en que ocurre (contados desde el mes 0, como en la
 * plantilla) y cuánto dura. La última fila es la duración del proyecto.
 * Null si no hay actividades.
 */
export function tablaCronograma(cronograma: Cronograma | null): BloqueDocumento | null {
  const actividades = cronograma?.actividades ?? [];
  if (actividades.length === 0) return null;
  const meses = duracionDelCronograma(cronograma)!;
  const inicio = Math.min(...actividades.map((a) => a.inicio));
  const fin = Math.max(...actividades.map(finDe));

  return {
    tipo: "tabla",
    titulo: "Cronograma del proyecto",
    columnas: ["Etapa", "Actividad", "Responsable", "Meses", "Duración"],
    filas: [
      ...ETAPAS_CRONOGRAMA.flatMap((etapa) =>
        actividades
          .filter((a) => a.etapa === etapa)
          .toSorted((a, b) => a.inicio - b.inicio)
          .map((a) => [ETAPAS[etapa], a.nombre, a.responsable, rangoMeses(a.inicio, finDe(a)), duracion(a.semanas)]),
      ),
      ["Total", "Duración del proyecto", "", rangoMeses(inicio, fin), plural(meses, "mes", "meses")].map((c) => (c ? negrita(c) : c)),
    ],
    fuente: FUENTE_ESTRUCTURACION,
  };
}
