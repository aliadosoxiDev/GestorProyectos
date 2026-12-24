import type { EquipoCosteado, EventoValorado, MatrizContingente, NivelContingente, Presupuesto, SumandoContingente, TratamientoRiesgo } from "@/db/schema";
import { calcularPresupuesto, equipoIncompleto, partidaIncompleta, presupuestoIncompleto, TOPE_CONTINGENTE } from "./calculo";
import { pesos, porcentaje } from "./pesos";

/**
 * La matriz de valoración de riesgos que sustenta el rubro contingente en
 * Reconstrucción (Anexo 7 del Manual OXI-R y su cartilla, el Anexo 7A). Hugo
 * decide el tratamiento de cada evento y los supuestos. El código calcula los
 * valores con las cifras del presupuesto y revisa lo que revisa la hoja.
 */

/** Las familias de costos del Anexo 7, con la fila donde se estima cada una. */
export const FAMILIAS_CONTINGENTE = {
  vigencia: { nombre: "Cambio de vigencia", fila: 52 },
  estudios: { nombre: "Estudios complementarios", fila: 53 },
  // Tiene rubro propio: la hoja la deja en cero y no admite contingente.
  disenos: { nombre: "Ajustes y complementación de estudios y diseños", fila: 54 },
  directos: { nombre: "Costos directos", fila: 55 },
  equipos: { nombre: "Gerencia e interventoría", fila: 56 },
  fiducia: { nombre: "Fiducia y gravamen a movimientos financieros", fila: 57 },
  seguridad: { nombre: "Seguridad y orden público", fila: 58 },
  continuidad: { nombre: "Continuidad de la dotación", fila: 59 },
  dano_obra: { nombre: "Daño súbito a la obra", fila: 60 },
} as const;

export type FamiliaContingente = keyof typeof FAMILIAS_CONTINGENTE;

export const esFamilia = (valor: string): valor is FamiliaContingente => Object.hasOwn(FAMILIAS_CONTINGENTE, valor);

/** Los eventos del Anexo 7, en el orden de la hoja. */
const EVENTOS = [
  ["insumos_smlmv", "vigencia", "Aumento de insumos de obra entre formulación e inicio, o de la mano de obra atada al salario mínimo si la ejecución pasa a otra vigencia"],
  ["ipc", "vigencia", "La inflación medida por el IPC podría afectar un servicio que admite ese índice"],
  ["trm", "vigencia", "La variación de la TRM podría afectar una compra expuesta a moneda extranjera"],
  ["cotizacion_vencida", "vigencia", "Una cotización o un APU podría perder vigencia antes de contratar"],
  ["norma_tributo", "vigencia", "Una nueva norma o tributo podría cambiar exigencias entre años"],
  ["plan_ambiental", "estudios", "Podría incluirse o actualizarse un PAGA, un plan ambiental o un plan de tránsito adicional"],
  ["estudios_adicionales", "estudios", "Podrían incorporarse estudios adicionales por condiciones identificadas durante la ejecución"],
  ["ajuste_disenos", "disenos", "La entidad nacional o la interventoría podría pedir actualizar o profundizar estudios"],
  ["condicion_sitio", "directos", "Una condición del sitio o del subsuelo no identificada exige una intervención excepcional"],
  ["dano_oculto", "directos", "Un daño oculto del activo exige obra o suministro extraordinario"],
  ["redes", "directos", "Una interferencia de redes no identificada altera trabajos de obra"],
  ["prolongacion", "equipos", "Una causa excepcional prolonga la dedicación aprobada"],
  ["fiducia_duracion", "fiducia", "La duración o pagos excepcionales alteran los costos asociados"],
  ["acceso", "seguridad", "Una restricción extraordinaria impide el acceso o los trabajos"],
  ["transporte", "seguridad", "Una alteración extraordinaria interrumpe el transporte o las entregas"],
  ["hecho_violento", "seguridad", "Un hecho violento ocasiona un daño o una medida adicional no cubierta"],
  ["sede_inhabilitada", "continuidad", "La inhabilidad de una sede afectada exige entrega o instalación temporal en un sitio autorizado"],
  ["evento_subito", "dano_obra", "Un evento súbito afecta obra realizada sin cobertura efectiva de póliza"],
] as const satisfies readonly (readonly [string, FamiliaContingente, string])[];

const PRIMERA_FILA = 26;

export type IdEvento = (typeof EVENTOS)[number][0];

export const EVENTOS_CONTINGENTE = EVENTOS.map(([id, familia, nombre], i) => ({ id: id as IdEvento, familia: familia as FamiliaContingente, nombre: nombre as string, fila: PRIMERA_FILA + i }));

export const IDS_EVENTO = EVENTOS.map(([id]) => id) as [IdEvento, ...IdEvento[]];

export const TRATAMIENTOS: Record<TratamientoRiesgo, string> = { no_aplica: "No aplica", cubierto: "Cubierto", contingente: "Contingente" };

export type NivelRiesgo = "ALTO" | "MEDIO" | "BAJO";

/** El nivel automático de la hoja: probabilidad por impacto, 6 o más es alto y 3 o 4 es medio. */
export function nivelDe(probabilidad: NivelContingente, impacto: NivelContingente): NivelRiesgo {
  const producto = probabilidad * impacto;
  return producto >= 6 ? "ALTO" : producto >= 3 ? "MEDIO" : "BAJO";
}

/** Si un evento trae todo lo que la hoja le pide a su tratamiento. */
export function eventoCompleto(e: EventoValorado): boolean {
  if (e.tratamiento === "no_aplica") return true;
  if (!e.razon.trim()) return false;
  return e.tratamiento === "cubierto" || (e.probabilidad !== null && e.impacto !== null);
}

/* -------------------------------------------------------------------------- */
/*                   Las cifras del presupuesto que se usan                    */
/* -------------------------------------------------------------------------- */

/** Una cifra del presupuesto sobre la que se calcula un costo eventual. Null si al presupuesto le falta. */
export type BaseContingente = {
  clave: string;
  etiqueta: string;
  medida: "pesos" | "mes";
  valor: number | null;
  /**
   * La única familia donde sirve. El personal es para el alza del salario
   * mínimo y los meses para una prolongación: cruzados, un mes más de gerencia
   * salía por el costo de todo su personal.
   */
  soloEn?: FamiliaContingente;
};

/** La clave de los pesos que trae un documento del expediente y no están en el presupuesto. */
export const BASE_MONTO = "monto";

const mesesDeEquipo = (e: EquipoCosteado) => Math.max(0, ...e.integrantes.map((i) => i.meses ?? 0));

export function basesContingente(presupuesto: Presupuesto): BaseContingente[] {
  const calculado = calcularPresupuesto(presupuesto);
  const bases: BaseContingente[] = [];
  presupuesto.componentes.forEach((c, k) => {
    const incompleto = c.partidas.some(partidaIncompleta);
    bases.push({ clave: `componente:${c.id}`, etiqueta: `Todo el componente ${c.nombre}`, medida: "pesos", valor: incompleto ? null : calculado.componentes[k].subtotal });
    c.partidas.forEach((p, j) =>
      bases.push({ clave: `partida:${p.id}`, etiqueta: p.concepto, medida: "pesos", valor: partidaIncompleta(p) ? null : calculado.componentes[k].partidas[j].total }),
    );
  });
  for (const [tipo, nombre] of [["gerencia", "gerencia"], ["interventoria", "interventoría"]] as const) {
    const equipo = presupuesto[tipo];
    const costo = calculado[tipo];
    if (!equipo || !costo) continue;
    const incompleto = equipoIncompleto(equipo);
    const meses = mesesDeEquipo(equipo);
    bases.push(
      { clave: `mes:${tipo}`, etiqueta: `Mes de ${nombre}`, medida: "mes", valor: incompleto || meses === 0 ? null : costo.total / meses, soloEn: "equipos" },
      { clave: `personal:${tipo}`, etiqueta: `Personal de ${nombre}`, medida: "pesos", valor: incompleto ? null : costo.totalPersonal, soloEn: "vigencia" },
    );
  }
  if (presupuesto.encargoFiduciario) {
    bases.push({ clave: "mes:fiducia", etiqueta: "Mes de encargo fiduciario", medida: "mes", valor: presupuesto.encargoFiduciario.valorMensual, soloEn: "fiducia" });
  }
  return bases;
}

/** Lo más que puede valer la cantidad de un sumando: la mitad de una partida, o un año más de un equipo. */
const TOPE_CANTIDAD = { pesos: 0.5, mes: 12 } as const;

export const cantidadValida = (medida: BaseContingente["medida"], cantidad: number) =>
  Number.isFinite(cantidad) && cantidad > 0 && cantidad <= TOPE_CANTIDAD[medida];

/* -------------------------------------------------------------------------- */
/*                                Las cuentas                                  */
/* -------------------------------------------------------------------------- */

export type CostoFamilia = {
  familia: FamiliaContingente;
  /** Null si falta el supuesto o una cifra del presupuesto. */
  valor: number | null;
  /** El supuesto y el cálculo, en una línea por sumando. */
  detalle: string;
};

export type ResultadoContingente = {
  /** Solo las familias con algún evento a contingente. */
  familias: CostoFamilia[];
  /** Suma de las familias. Null si la matriz está incompleta. */
  total: number | null;
  /** El presupuesto menos el contingente, con el gravamen que le toca. Null si le faltan cifras. */
  sinContingente: number | null;
  /** El porcentaje central del Anexo 7: total sobre el presupuesto sin contingente. */
  porcentaje: number | null;
  /** El mismo valor sobre los costos directos, que es como lo guarda el presupuesto. */
  sobreDirectos: number | null;
  faltantes: string[];
};

const conPunto = (texto: string) => texto.trim().replace(/[\s.]*$/, ".");

function valorSumando(s: SumandoContingente, bases: Map<string, BaseContingente>): { valor: number; cuenta: string } | null {
  if (s.base === BASE_MONTO) return { valor: Math.round(s.cantidad), cuenta: pesos(s.cantidad) };
  const base = bases.get(s.base);
  if (!base || base.valor === null || !cantidadValida(base.medida, s.cantidad)) return null;
  const valor = Math.round(base.valor * s.cantidad);
  const etiqueta = base.medida === "mes" ? base.etiqueta.replace(/^Mes de /, "") : base.etiqueta;
  const cuenta =
    base.medida === "mes"
      ? `${s.cantidad.toLocaleString("es-CO")} ${s.cantidad === 1 ? "mes" : "meses"} de ${etiqueta} por ${pesos(base.valor)} al mes = ${pesos(valor)}`
      : `${porcentaje(s.cantidad)} de ${pesos(base.valor)} (${etiqueta}) = ${pesos(valor)}`;
  return { valor, cuenta };
}

function costoFamilia(familia: FamiliaContingente, matriz: MatrizContingente, bases: Map<string, BaseContingente>): CostoFamilia {
  const sumandos = matriz.costos.filter((c) => c.familia === familia).flatMap((c) => c.sumandos);
  const calculados = sumandos.map((s) => ({ s, r: valorSumando(s, bases) }));
  const detalle = calculados.map(({ s, r }) => [conPunto(s.supuesto), r && conPunto(r.cuenta)].filter(Boolean).join(" ")).join(" ");
  if (calculados.length === 0 || calculados.some(({ r }) => r === null)) return { familia, valor: null, detalle };
  const valor = calculados.reduce((t, { r }) => t + r!.valor, 0);
  return { familia, valor, detalle: calculados.length > 1 ? `${detalle} Suma ${pesos(valor)}.` : detalle };
}

/** Los valores de la matriz con las cifras de hoy del presupuesto. Null si el presupuesto no la lleva. */
export function resultadoContingente(presupuesto: Presupuesto): ResultadoContingente | null {
  const matriz = presupuesto.riesgos;
  if (!matriz) return null;
  const valorados = new Map(matriz.eventos.map((e) => [e.id, e]));
  const bases = new Map(basesContingente(presupuesto).map((b) => [b.clave, b]));
  const faltantes: string[] = [];

  for (const evento of EVENTOS_CONTINGENTE) {
    const e = valorados.get(evento.id);
    if (!e || !eventoCompleto(e)) faltantes.push(`Valorar el evento "${evento.nombre}".`);
  }

  const conContingente = new Set(EVENTOS_CONTINGENTE.filter((e) => valorados.get(e.id)?.tratamiento === "contingente").map((e) => e.familia));
  const familias = (Object.keys(FAMILIAS_CONTINGENTE) as FamiliaContingente[]).filter((f) => conContingente.has(f)).map((f) => costoFamilia(f, matriz, bases));
  for (const f of familias) {
    // La hoja tampoco acepta una familia a contingente con valor cero.
    if (!f.valor) faltantes.push(`Estimar el costo eventual de ${FAMILIAS_CONTINGENTE[f.familia].nombre}.`);
  }

  const total = faltantes.length > 0 ? null : familias.reduce((t, f) => t + f.valor!, 0);
  const calculado = calcularPresupuesto({ ...presupuesto, porcentajeContingente: 0 });
  const sinContingente = presupuestoIncompleto(presupuesto) || calculado.total <= 0 ? null : Math.round(calculado.total);
  const directos = presupuesto.componentes.some((c) => c.partidas.some(partidaIncompleta)) ? 0 : calculado.costosDirectos;
  return {
    familias,
    total,
    sinContingente,
    porcentaje: total !== null && sinContingente !== null ? total / sinContingente : null,
    sobreDirectos: total !== null && directos > 0 ? total / directos : null,
    faltantes,
  };
}

/** Cómo se cita la matriz como fuente del porcentaje. */
export const FUENTE_MATRIZ = "Matriz de riesgos del rubro contingente (Anexo 7)";

/**
 * Pone en el presupuesto el contingente que sustenta la matriz, sin pasar del
 * tope. Lo que fijó el equipo o trae el expediente no se toca: si no cuadra
 * con la matriz, es una alerta (`contingente_sin_sustento`).
 */
export function sustentarContingente(presupuesto: Presupuesto): Presupuesto {
  const { fuenteContingente: fuente } = presupuesto;
  if (fuente && fuente.origen !== "calculado") return presupuesto;
  const sobreDirectos = resultadoContingente(presupuesto)?.sobreDirectos ?? null;
  if (sobreDirectos === null) return presupuesto;
  return {
    ...presupuesto,
    porcentajeContingente: Math.min(sobreDirectos, TOPE_CONTINGENTE),
    fuenteContingente: { origen: "calculado", referencia: FUENTE_MATRIZ, fecha: fuente?.fecha ?? null },
  };
}
