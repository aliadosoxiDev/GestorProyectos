import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import type { Parametros, ResultadoEvaluacion } from "./domain/flujo";
import type { Financiacion, Regionalizacion } from "./domain/programacion";

const decimal = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });

/** Los parámetros del DNP dichos en una línea: código, tasa, razón precio cuenta y fuente. */
export function textoParametros(p: Parametros): string {
  return `${p.codigo} (${p.nombre}): tasa social de descuento ${porcentaje(p.tasaDescuento)}, razón precio cuenta ${p.rpcEstandar === null ? "por concepto" : decimal(p.rpcEstandar)}. Fuente: ${p.fuente}`;
}

/**
 * Lo que calcula el código de la evaluación económica y la financiación, como
 * lo lee Hugo: el resultado o lo que falta, las fuentes contra el total y la
 * regionalización. Hugo no calcula nada de esto: lo explica.
 */
export function textoEvaluacion({
  resultado,
  financiacion,
  regionalizacion,
  disponibles,
}: {
  resultado: ResultadoEvaluacion;
  financiacion: Financiacion;
  regionalizacion: Regionalizacion | null;
  /** Los parámetros cargados, para elegirlos. */
  disponibles: readonly Parametros[];
}): string {
  const lineas = ["=== EVALUACIÓN ECONÓMICA Y FINANCIACIÓN (las calcula el código) ==="];
  lineas.push(
    disponibles.length === 0
      ? "Parámetros del DNP cargados: ninguno. El equipo los carga con su fuente: sin ellos la evaluación no se calcula ni se exige para radicar."
      : `Parámetros del DNP cargados:\n${disponibles.map((p) => `- ${textoParametros(p)}`).join("\n")}`,
  );

  if (resultado.estado === "incompleta") {
    lineas.push(`Evaluación: no se calcula. Falta ${resultado.faltan.join(", ")}.`);
  } else {
    const { indicadores: i, metodo, flujo } = resultado;
    lineas.push(`Evaluación (${metodo === "costo_beneficio" ? "costo-beneficio" : "costo-eficiencia"}, a precios cuenta, con ${resultado.parametros.codigo}):`);
    lineas.push(`- Valor presente de los costos: ${pesos(i.vpc)}. Costo anual equivalente: ${pesos(i.cae)}.`);
    if (i.vpb !== null) lineas.push(`- Valor presente de los beneficios: ${pesos(i.vpb)}.${i.vps > 0 ? ` Valor presente del salvamento: ${pesos(i.vps)}.` : ""} Valor presente neto: ${pesos(i.vpn!)}.`);
    if (metodo === "costo_beneficio") {
      lineas.push(`- Tasa interna de retorno: ${i.tir === null ? "no se puede calcular con este flujo" : porcentaje(i.tir)}. Relación beneficio costo: ${i.rbc === null ? "sin costos" : decimal(i.rbc)}.`);
    }
    if (i.costoPorBeneficiario !== null) lineas.push(`- Costo por beneficiario: ${pesos(i.costoPorBeneficiario)}.`);
    lineas.push(
      `- Flujo neto por año: ${flujo.map((f) => `${f.anio ?? `año ${f.periodo}`} ${pesos(f.neto)}`).join(", ")}.`,
      `- Sensibilidad: ${resultado.sensibilidad
        .map((e) => `${e.nombre.toLowerCase()}, ${e.vpn === null ? `valor presente de los costos ${pesos(e.vpc)}` : `valor presente neto ${pesos(e.vpn)}`}`)
        .join(". ")}.`,
    );
    if (resultado.sinRespaldo.length > 0) lineas.push(`- Supuestos sin respaldo: ${resultado.sinRespaldo.join(", ")}.`);
    for (const a of resultado.avisos) lineas.push(`- ${a}`);
  }

  const f = financiacion;
  lineas.push(
    f.total === null
      ? "Financiación: el presupuesto todavía no tiene total para comparar las fuentes."
      : `Financiación: las fuentes suman ${pesos(f.suma)} de un total de ${pesos(f.total)}${f.cuadra ? ", cuadran" : `, ${f.sinValor > 0 ? `${f.sinValor} sin valor y ` : ""}no cuadran`}.${
          f.porVigencia.length > 0 ? ` Por vigencia: ${f.porVigencia.map((v) => `${v.vigencia} ${pesos(v.valor)}`).join(", ")}.` : ""
        }`,
  );
  if (regionalizacion) {
    const r = regionalizacion;
    lineas.push(
      `Regionalización: ${r.municipios.length > 0 ? r.municipios.map((m) => `${m.municipio} ${pesos(m.valor)}`).join(", ") : "ningún municipio"}${
        r.sinRegionalizar > 0 ? `. Directos sin regionalizar ${pesos(r.sinRegionalizar)}` : ""
      }${r.transversales > 0 ? `. Transversales sin regla de reparto ${pesos(r.transversales)}` : ""}.`,
    );
  }
  return lineas.join("\n");
}
