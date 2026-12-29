import type { Cronograma, FaseProyecto, OpcionVinculacion, Presupuesto, SeveridadObservacion } from "@/db/schema";
import { admiteHonorariosDeReferencia } from "@/features/catalogos/tipologias";
import { aiuIncompleto, calcularPresupuesto, equipoIncompleto, TOPE_CONTINGENTE, type PresupuestoCalculado } from "./calculo";
import { cantidadesDistintas, type AlcancePresupuesto } from "./alcance-presupuesto";
import { cifrasEstimadas } from "./estimados";
import { finDe, mesesDe, resumenCronograma, SEMANAS_EN_PLANTILLA } from "./cronograma";
import { pesos, porcentaje } from "./pesos";
import { conIva } from "./cotizaciones";
import { leerRangoCosto } from "./rango-costo";
import { resultadoContingente } from "./riesgos";

/**
 * Lo que el código revisa del presupuesto y el cronograma sin llamar al
 * modelo: cifras que faltan, la estructura de costos de los Anexos 13 y 23,
 * el costo frente al estimado de Ideación y la coherencia entre los dos.
 * Alta: el presupuesto está incompleto o rompe una regla del anexo. Media:
 * hay que revisarlo o conseguir un soporte.
 */

export type CodigoAlerta =
  | "sin_componentes"
  | "componente_vacio"
  | "precio_distinto"
  | "supera_acuerdo_marco"
  | "cifra_en_cero"
  | "sin_precio"
  | "sin_cantidad"
  | "precio_sin_soporte"
  | "cantidad_estimada"
  | "distinta_del_alcance"
  | "cifras_estimadas"
  | "contingente_excede"
  | "matriz_incompleta"
  | "contingente_sin_sustento"
  | "falta_gerencia"
  | "falta_interventoria"
  | "equipo_incompleto"
  | "honorarios_sin_cotizacion"
  | "falta_fiducia"
  | "fiducia_sin_interventoria"
  | "aiu_incompleto"
  | "aiu_sin_obra"
  | "fuera_de_rango"
  | "sin_cronograma"
  | "componente_sin_actividad"
  | "actividad_sin_componente"
  | "cronograma_excede_plantilla"
  | "equipo_excede_cronograma"
  | "fiducia_excede_cronograma"
  | "transversal_duplicado";

export type AlertaPresupuesto = {
  codigo: CodigoAlerta;
  severidad: SeveridadObservacion;
  mensaje: string;
  /** Lo que la alerta señala, para marcarlo en la tabla. */
  componenteId?: string;
  partidaId?: string;
  actividadId?: string;
};

export type DatosAlertas = {
  presupuesto: Presupuesto;
  cronograma: Cronograma | null;
  opcion: OpcionVinculacion | null;
  fase: FaseProyecto | null;
  /** La del Anexo 1: decide si los honorarios de las gobernaciones sirven de referencia. */
  tipologia: string | null;
  /** `costoEstimado.rango` de la idea aprobada. */
  costoEstimado: string | null;
  /** Las cantidades del alcance confirmado. Sin él no se comparan. */
  alcance?: AlcancePresupuesto | null;
};

/** Holgura frente al rango de Ideación: es un orden de magnitud, no una cotización. */
export const MARGEN_RANGO = 0.2;

export function alertasPresupuesto(datos: DatosAlertas): AlertaPresupuesto[] {
  const calculado = calcularPresupuesto(datos.presupuesto);
  return [
    ...alertasPartidas(datos),
    ...alertasEstimados(datos.presupuesto),
    ...alertasAlcance(datos),
    ...auditarPartidas(datos.presupuesto),
    ...alertasTransversales(datos.presupuesto),
    ...alertasEstructura(datos, calculado),
    ...alertasContingente(datos.presupuesto),
    ...alertasRango(datos, calculado),
    ...alertasCronograma(datos),
  ];
}

/** Los estimados de Hugo cuentan en el total, pero el proyecto no sigue hasta que el equipo los confirme. */
function alertasEstimados(presupuesto: Presupuesto): AlertaPresupuesto[] {
  const n = cifrasEstimadas(presupuesto).length;
  if (n === 0) return [];
  return [
    {
      codigo: "cifras_estimadas",
      severidad: "alta",
      mensaje: `${n === 1 ? "Hay una cifra estimada" : `Hay ${n} cifras estimadas`} por Hugo sin confirmar. Confírmalas o cámbialas en la tabla antes de pasar a Formulación.`,
    },
  ];
}

/** Las cantidades que no son las del alcance: las dejó así el equipo o el alcance cambió después. */
function alertasAlcance({ presupuesto, alcance }: DatosAlertas): AlertaPresupuesto[] {
  return cantidadesDistintas(presupuesto, alcance).flatMap(({ componente, partidas }) =>
    partidas.map((p) => ({
      codigo: "distinta_del_alcance" as const,
      severidad: "media" as const,
      mensaje: `"${p.concepto}" lleva ${p.cantidad?.toLocaleString("es-CO") ?? "la cantidad vacía"} y el alcance confirmado dice ${componente.cantidad.toLocaleString("es-CO")} de ${componente.nombre}. ${
        p.fuenteCantidad?.origen === "equipo" ? "La escribió el equipo y se respeta. Corrígela en la tabla si ya no va." : "Vuelve a armar el presupuesto para tomarla del alcance."
      }`,
    })),
  );
}

/** La revisión avisa sin corregir diferencias que podrían corresponder a condiciones locales. */
function auditarPartidas(presupuesto: Presupuesto): AlertaPresupuesto[] {
  const alertas: AlertaPresupuesto[] = [];
  const grupos = new Map<string, { nombre: string; valores: Set<number> }>();
  const normalizar = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  for (const c of presupuesto.componentes) {
    for (const p of c.partidas) {
      if (p.valorUnitario === 0 || p.cantidad === 0) {
        const campos = [p.valorUnitario === 0 && "precio", p.cantidad === 0 && "cantidad"].filter(Boolean).join(" y ");
        alertas.push({ codigo: "cifra_en_cero", severidad: "media", mensaje: `Revisa "${p.concepto}" en ${c.nombre}. Tiene ${campos} en cero.` });
      }
      if (!p.valorUnitario) continue;
      const clave = JSON.stringify([normalizar(p.concepto), normalizar(p.unidad), p.aplicaIva]);
      const grupo = grupos.get(clave) ?? { nombre: `${p.concepto} por ${p.unidad}`, valores: new Set<number>() };
      grupo.valores.add(p.valorUnitario);
      grupos.set(clave, grupo);
    }
  }
  for (const { nombre, valores } of grupos.values()) {
    if (valores.size < 2) continue;
    alertas.push({
      codigo: "precio_distinto", severidad: "media",
      mensaje: `"${nombre}" tiene precios unitarios diferentes, entre ${pesos(Math.min(...valores))} y ${pesos(Math.max(...valores))}. Revisa las fuentes.`,
    });
  }
  return alertas;
}

/**
 * Los costos que el presupuesto ya suma aparte y cómo se reconocen en el
 * nombre de una partida. Contarlos otra vez fue una observación del ministerio
 * en dos de los expedientes aprobados que revisamos.
 */
const TRANSVERSALES: { nombre: string; patron: RegExp; loCuenta: (p: Presupuesto) => boolean }[] = [
  { nombre: "el gravamen a los movimientos financieros", patron: /\b(gmf|gravamen(es)? (a|de) (los )?movimientos financieros|(4|cuatro) ?(x|por) ?(1[. ]?000|mil)(?! ?(mm|cm|m|g|ml)\b))\b/, loCuenta: () => true },
  { nombre: "el encargo fiduciario", patron: /\b(encargo fiduciario|fiducia|comision fiduciaria)\b/, loCuenta: (p) => p.encargoFiduciario !== null },
  { nombre: "la interventoría", patron: /\binterventoria\b/, loCuenta: (p) => p.interventoria !== null },
  { nombre: "la gerencia", patron: /\bgerencia (del|de) proyecto\b/, loCuenta: (p) => p.gerencia !== null },
  { nombre: "el AIU de la obra", patron: /\baiu\b|\ba\.i\.u\b|\badministracion\b.*\butilidad(es)?\b|\biva sobre (la )?utilidad\b/, loCuenta: (p) => Boolean(p.aiu) },
  { nombre: "el rubro contingente", patron: /\b(rubro )?contingentes?\b/, loCuenta: (p) => p.porcentajeContingente > 0 },
];

function alertasTransversales(presupuesto: Presupuesto): AlertaPresupuesto[] {
  return presupuesto.componentes.flatMap((c) =>
    c.partidas.flatMap((p) => {
      const concepto = p.concepto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
      const repetido = TRANSVERSALES.find((t) => t.patron.test(concepto) && t.loCuenta(presupuesto));
      if (!repetido) return [];
      return [
        {
          codigo: "transversal_duplicado" as const,
          severidad: "media" as const,
          mensaje: `"${p.concepto}" parece repetir ${repetido.nombre}, que el presupuesto ya suma aparte. Quítalo de ${c.nombre} si es el mismo costo.`,
          componenteId: c.id,
          partidaId: p.id,
        },
      ];
    }),
  );
}

function alertasPartidas({ presupuesto, fase }: DatosAlertas): AlertaPresupuesto[] {
  if (presupuesto.componentes.length === 0) {
    return [{ codigo: "sin_componentes", severidad: "alta", mensaje: "El presupuesto no tiene componentes." }];
  }
  const alertas: AlertaPresupuesto[] = [];
  for (const c of presupuesto.componentes) {
    if (c.partidas.length === 0) {
      alertas.push({ codigo: "componente_vacio", severidad: "alta", mensaje: `El componente "${c.nombre}" no tiene ítems.`, componenteId: c.id });
    }
    for (const p of c.partidas) {
      const ids = { componenteId: c.id, partidaId: p.id };
      if (p.valorUnitario === null) {
        alertas.push({ codigo: "sin_precio", severidad: "alta", mensaje: `Falta el valor unitario de "${p.concepto}".`, ...ids });
      } else if (fase === "factibilidad" && p.fuentePrecio?.origen === "calculado") {
        alertas.push({
          codigo: "precio_sin_soporte",
          severidad: "media",
          mensaje: `El precio de "${p.concepto}" lo calculó Hugo. En factibilidad necesita una cotización o el certificado de precios unitarios.`,
          ...ids,
        });
      }
      // Un peso de holgura por el redondeo del IVA.
      if (p.topeAcuerdo && p.valorUnitario !== null && !p.llevaAiu && conIva({ valorUnitario: p.valorUnitario, aplicaIva: p.aplicaIva }) > conIva(p.topeAcuerdo) + 1) {
        alertas.push({
          codigo: "supera_acuerdo_marco",
          severidad: "alta",
          mensaje: `El precio de "${p.concepto}" es ${pesos(conIva({ valorUnitario: p.valorUnitario, aplicaIva: p.aplicaIva }))} con impuestos y supera el de Colombia Compra, ${pesos(conIva(p.topeAcuerdo))}. El ministerio no acepta un valor mayor.`,
          ...ids,
        });
      }
      if (p.cantidad === null) {
        alertas.push({ codigo: "sin_cantidad", severidad: "alta", mensaje: `Falta la cantidad de "${p.concepto}".`, ...ids });
      } else if (fase === "factibilidad" && p.cantidadEstimada) {
        alertas.push({
          codigo: "cantidad_estimada",
          severidad: "media",
          mensaje: `La cantidad de "${p.concepto}" se estimó con la ficha. En factibilidad debe salir de los estudios.`,
          ...ids,
        });
      }
    }
  }
  return alertas;
}

/** Componentes mínimos de los Anexos 13 (Fiducia) y 23 (Convenio). */
function alertasEstructura({ presupuesto, opcion, tipologia }: DatosAlertas, calculado: PresupuestoCalculado): AlertaPresupuesto[] {
  const alertas: AlertaPresupuesto[] = [];

  if (aiuIncompleto(presupuesto)) {
    alertas.push({
      codigo: "aiu_incompleto",
      severidad: "alta",
      mensaje: "Hay obra y faltan los porcentajes de administración, imprevistos y utilidad (AIU). Salen del análisis del AIU que hace el ingeniero.",
    });
  } else if (presupuesto.aiu && !calculado.aiu && (presupuesto.aiu.administracion || presupuesto.aiu.imprevistos || presupuesto.aiu.utilidad)) {
    alertas.push({ codigo: "aiu_sin_obra", severidad: "alta", mensaje: "El presupuesto trae el AIU y ningún ítem está marcado como obra: no se está sumando." });
  }

  if (presupuesto.porcentajeContingente > TOPE_CONTINGENTE) {
    alertas.push({
      codigo: "contingente_excede",
      severidad: "alta",
      mensaje: `El rubro contingente es del ${porcentaje(presupuesto.porcentajeContingente)} y el máximo es el ${porcentaje(TOPE_CONTINGENTE)} de los costos directos.`,
    });
  }

  // En Fiducia la gerencia y la interventoría son obligatorias. En Convenio, solo si la entidad las pide.
  if (opcion === "fiducia") {
    if (!presupuesto.gerencia) alertas.push({ codigo: "falta_gerencia", severidad: "alta", mensaje: "En Fiducia el presupuesto debe incluir la gerencia del proyecto." });
    if (!presupuesto.interventoria) alertas.push({ codigo: "falta_interventoria", severidad: "alta", mensaje: "En Fiducia el presupuesto debe incluir la interventoría." });
    if (!presupuesto.encargoFiduciario) alertas.push({ codigo: "falta_fiducia", severidad: "alta", mensaje: "En Fiducia el presupuesto debe incluir el encargo fiduciario." });
  }
  if (opcion === "convenio" && presupuesto.encargoFiduciario && !presupuesto.interventoria) {
    alertas.push({
      codigo: "fiducia_sin_interventoria",
      severidad: "alta",
      mensaje: "En Convenio la fiducia solo se incluye si hay interventoría (Anexo 23).",
    });
  }

  for (const [nombre, equipo, total] of [
    ["La gerencia", presupuesto.gerencia, calculado.gerencia?.total],
    ["La interventoría", presupuesto.interventoria, calculado.interventoria?.total],
  ] as const) {
    if (!equipo) continue;
    if (equipoIncompleto(equipo) || !total) {
      alertas.push({
        codigo: "equipo_incompleto",
        severidad: "alta",
        mensaje: `${nombre} debe costearse con su equipo de trabajo: personas, valor mensual, meses y factor multiplicador.`,
      });
    }
    if (!admiteHonorariosDeReferencia(tipologia) && equipo.integrantes.some((i) => i.valorMensual !== null && i.fuente?.origen === "calculado")) {
      alertas.push({
        codigo: "honorarios_sin_cotizacion",
        severidad: "media",
        mensaje: `${nombre} tiene honorarios de referencia que buscó Hugo. Solo sirven en proyectos de mobiliario escolar: aquí se necesitan cotizaciones.`,
      });
    }
  }

  return alertas;
}

/** Diferencia entre el contingente y su matriz que solo es redondeo: media décima de punto. */
const MARGEN_CONTINGENTE = 0.0005;

/** El contingente se sustenta con la matriz de riesgos (Anexo 7 de OXI-R), si el presupuesto la lleva. */
function alertasContingente(presupuesto: Presupuesto): AlertaPresupuesto[] {
  const matriz = resultadoContingente(presupuesto);
  if (!matriz) return [];
  if (matriz.faltantes.length > 0) {
    return [{ codigo: "matriz_incompleta", severidad: "media", mensaje: `La matriz de riesgos del contingente está incompleta. ${matriz.faltantes.slice(0, 3).join(" ")}` }];
  }
  if (matriz.sobreDirectos === null || Math.abs(matriz.sobreDirectos - presupuesto.porcentajeContingente) <= MARGEN_CONTINGENTE) return [];
  const sustenta = `La matriz de riesgos sustenta un contingente del ${porcentaje(matriz.sobreDirectos)} de los costos directos y el presupuesto lleva el ${porcentaje(presupuesto.porcentajeContingente)}.`;
  return [
    {
      codigo: "contingente_sin_sustento",
      severidad: "media",
      mensaje: matriz.sobreDirectos > TOPE_CONTINGENTE ? `${sustenta} El máximo es el ${porcentaje(TOPE_CONTINGENTE)}: revisa los supuestos.` : `${sustenta} Deben coincidir.`,
    },
  ];
}

function alertasRango({ costoEstimado }: DatosAlertas, calculado: PresupuestoCalculado): AlertaPresupuesto[] {
  const rango = leerRangoCosto(costoEstimado);
  if (!rango || calculado.total === 0) return [];
  if (calculado.total >= rango.min * (1 - MARGEN_RANGO) && calculado.total <= rango.max * (1 + MARGEN_RANGO)) return [];
  return [
    {
      codigo: "fuera_de_rango",
      severidad: "media",
      mensaje: `El total, ${pesos(calculado.total)}, se aleja del costo estimado en Ideación (${costoEstimado}). Revisa las cantidades o actualiza la ficha.`,
    },
  ];
}

function alertasCronograma({ presupuesto, cronograma }: DatosAlertas): AlertaPresupuesto[] {
  if (!cronograma || cronograma.actividades.length === 0) {
    return [{ codigo: "sin_cronograma", severidad: "alta", mensaje: "Falta el cronograma." }];
  }
  const alertas: AlertaPresupuesto[] = [];
  const actividades = cronograma.actividades;
  const componentes = new Set(presupuesto.componentes.map((c) => c.id));

  for (const c of presupuesto.componentes) {
    if (!actividades.some((a) => a.componenteId === c.id)) {
      alertas.push({
        codigo: "componente_sin_actividad",
        severidad: "alta",
        mensaje: `El componente "${c.nombre}" no tiene actividades en el cronograma.`,
        componenteId: c.id,
      });
    }
  }
  for (const a of actividades) {
    if (a.componenteId !== null && !componentes.has(a.componenteId)) {
      alertas.push({
        codigo: "actividad_sin_componente",
        severidad: "media",
        mensaje: `La actividad "${a.nombre}" apunta a un componente que ya no está en el presupuesto.`,
        actividadId: a.id,
      });
    }
  }

  const ultima = Math.max(...actividades.map(finDe));
  if (ultima > SEMANAS_EN_PLANTILLA) {
    alertas.push({
      codigo: "cronograma_excede_plantilla",
      severidad: "media",
      mensaje: `El cronograma dura ${mesesDe(ultima)} meses y la plantilla llega hasta el mes 15. Habrá que ampliarla al pasarla a Excel.`,
    });
  }

  const resumen = resumenCronograma(cronograma);
  for (const [nombre, equipo, tramo] of [
    ["la gerencia", presupuesto.gerencia, resumen.gerencia],
    ["la interventoría", presupuesto.interventoria, resumen.interventoria],
  ] as const) {
    const meses = Math.max(0, ...(equipo?.integrantes ?? []).map((i) => i.meses ?? 0));
    if (equipo && tramo && meses > tramo.meses) {
      alertas.push({
        codigo: "equipo_excede_cronograma",
        severidad: "media",
        mensaje: `El equipo de ${nombre} está presupuestado por ${meses} meses y en el cronograma dura ${tramo.meses}.`,
      });
    }
  }

  const mesesFiducia = presupuesto.encargoFiduciario?.meses ?? 0;
  if (resumen.proyecto && mesesFiducia > resumen.proyecto.meses) {
    alertas.push({
      codigo: "fiducia_excede_cronograma",
      severidad: "media",
      mensaje: `El encargo fiduciario está presupuestado por ${mesesFiducia} meses y el proyecto dura ${resumen.proyecto.meses}.`,
    });
  }

  return alertas;
}
