import type { Cronograma, EquipoCosteado, FaseProyecto, FuenteCifra, OpcionVinculacion, Presupuesto } from "@/db/schema";
import type { AlcancePresupuesto } from "./domain/alcance-presupuesto";
import { alertasPresupuesto } from "./domain/alertas";
import { aiuIncompleto, calcularPresupuesto, directosIncompletos, equipoIncompleto, partidaIncompleta, presupuestoIncompleto, TARIFA_GMF, type EquipoCalculado } from "./domain/calculo";
import { ETAPAS, ETAPAS_CRONOGRAMA } from "./domain/catalogo";
import { finDe, mesDe, resumenCronograma } from "./domain/cronograma";
import { pesos, pesosEnLetras, porcentaje } from "./domain/pesos";
import { EVENTOS_CONTINGENTE, FAMILIAS_CONTINGENTE, resultadoContingente } from "./domain/riesgos";

/**
 * El presupuesto y el cronograma de Estructuración como los leen el evaluador
 * y el formulador: las cifras que calcula el código, el origen de cada una y
 * lo que falta. El modelo no suma nada: todo valor sale de `calculo.ts`.
 */

export type DatosPresupuestoAgentes = {
  presupuesto: Presupuesto;
  cronograma: Cronograma | null;
  opcion: OpcionVinculacion | null;
  fase: FaseProyecto | null;
  tipologia: string | null;
  /** `costoEstimado.rango` de la idea aprobada, para la alerta de rango. */
  costoEstimado?: string | null;
  /** Para avisar qué cantidades no son las del alcance confirmado. */
  alcance?: AlcancePresupuesto | null;
};

/** De dónde sale una cifra, dicho para el modelo. */
export function origenCifra(fuente: FuenteCifra | null): string {
  if (!fuente) return "sin fuente";
  switch (fuente.origen) {
    case "expediente":
      return `del expediente (${fuente.referencia?.trim().replace(/\.+$/, "") ?? "sin cita"})`;
    case "equipo":
      return "la escribió el equipo";
    case "alcance":
      return `del alcance que confirmó el equipo (${fuente.referencia ?? "sin detalle"})`;
    case "calculado":
      return fuente.referencia ? `la calculó Hugo (${fuente.referencia.trim().replace(/\.+$/, "")})` : "la estimó Hugo, sin soporte";
    case "estimado":
      return `estimado de Hugo por confirmar${fuente.referencia ? ` (${fuente.referencia.trim().replace(/\.+$/, "")})` : ""}`;
  }
}

const cifra = (valor: number | null) => (valor === null ? "sin valor" : pesos(valor));

/** Un total al que le falta una cifra no se da: contaría lo que falta como 0. */
const total = (valor: number, incompleto: boolean) => (incompleto ? "por confirmar, faltan cifras" : pesos(valor));

export const plural = (n: number, singular: string, varios: string) => `${n} ${n === 1 ? singular : varios}`;

/** Duración del proyecto en meses según el cronograma. Null si no hay actividades. */
export function duracionDelCronograma(cronograma: Cronograma | null): number | null {
  return cronograma ? (resumenCronograma(cronograma).proyecto?.meses ?? null) : null;
}

function lineasEquipo(nombre: string, equipo: EquipoCosteado, calculado: EquipoCalculado): string[] {
  return [
    `- ${nombre}, con IVA: ${total(calculado.total, equipoIncompleto(equipo))}. Factor multiplicador ${equipo.factorMultiplicador ?? "sin valor"}. Origen: ${origenCifra(equipo.fuente)}.`,
    ...equipo.integrantes.map(
      (i) =>
        `  - ${i.rol} (${porcentaje(i.dedicacion)} de dedicación, ${i.meses ?? "sin"} meses, ${cifra(i.valorMensual)} al mes, origen: ${origenCifra(i.fuente)}). Perfil: ${i.perfil}`,
    ),
    `  - Gastos logísticos: ${pesos(calculado.logisticos)}.`,
  ];
}

/** Los riesgos que sustentan el contingente: solo los eventos a contingente y la cuenta de cada familia. */
function lineasRiesgos(presupuesto: Presupuesto): string[] {
  const resultado = resultadoContingente(presupuesto);
  if (!resultado) return [];
  const valorados = new Map(presupuesto.riesgos!.eventos.map((e) => [e.id, e]));
  const eventos = EVENTOS_CONTINGENTE.flatMap((evento) => {
    const e = valorados.get(evento.id);
    return e?.tratamiento === "contingente" ? [`- ${evento.nombre}. ${e.razon}`] : [];
  });
  return [
    "",
    "Matriz de riesgos que sustenta el rubro contingente (Anexo 7), eventos a contingente:",
    ...(eventos.length > 0 ? eventos : ["- Ninguno."]),
    ...resultado.familias.map((f) => `- Costo eventual de ${FAMILIAS_CONTINGENTE[f.familia].nombre}: ${cifra(f.valor)}. ${f.detalle}`),
  ];
}

/**
 * El texto completo: total y estructura de costos, cada ítem con su origen,
 * los equipos de gerencia e interventoría, las alertas del código y el
 * cronograma por etapas.
 */
export function textoPresupuesto(datos: DatosPresupuestoAgentes): string {
  const { presupuesto, cronograma } = datos;
  const calculado = calcularPresupuesto(presupuesto);
  const totalIncompleto = presupuestoIncompleto(presupuesto);
  const participacion = (valor: number) => (calculado.total > 0 && !totalIncompleto ? ` (${porcentaje(valor / calculado.total)} del total)` : "");
  const duracion = duracionDelCronograma(cronograma);

  const lineas: string[] = [
    totalIncompleto
      ? `Valor total del proyecto: por confirmar. Sin las cifras que faltan, la suma da ${pesos(calculado.total)}, que no es el total.`
      : `Valor total del proyecto: ${pesos(calculado.total)} (${pesosEnLetras(calculado.total)}). Los gastos financieros son ${pesos(calculado.gmf)}.`,
    `Duración del proyecto según el cronograma: ${duracion === null ? "sin cronograma" : `${duracion} meses`}.`,
    "",
    "Costos directos por componente:",
  ];

  const sinDirectos = directosIncompletos(presupuesto);
  presupuesto.componentes.forEach((c, k) => {
    const componente = calculado.componentes[k];
    const incompleto = c.partidas.some(partidaIncompleta);
    lineas.push(`${k + 1}. ${c.nombre}: ${total(componente.subtotal, incompleto)}${incompleto ? "" : participacion(componente.subtotal)}`);
    c.partidas.forEach((p, j) => {
      const cantidad = p.cantidad === null ? "Sin cantidad" : `${p.cantidad} ${p.unidad}${p.cantidadEstimada ? ", estimada con la ficha," : ""}`;
      const precio = p.valorUnitario === null ? "sin precio" : `a ${pesos(p.valorUnitario)} ${p.llevaAiu ? "más AIU" : p.aplicaIva ? "más IVA" : "sin IVA"}`;
      const flete = p.flete > 0 ? `, flete ${pesos(p.flete)}` : "";
      lineas.push(
        `   ${k + 1}.${j + 1} ${p.concepto}. ${cantidad} ${precio}${flete}. ` +
          `Total ${total(componente.partidas[j].total, partidaIncompleta(p))}. Precio: ${origenCifra(p.fuentePrecio)}. Cantidad: ${origenCifra(p.fuenteCantidad)}.`,
        ...(p.cotizaciones ?? []).map((q) => `      Otra cotización: ${q.proveedor}, ${pesos(q.valorUnitario)} ${q.aplicaIva ? "más IVA" : "sin IVA"}. ${q.cumple ? "Cumple" : `No cumple${q.motivo ? `: ${q.motivo}` : ""}`}. Está en ${q.referencia}.`),
        ...(p.topeAcuerdo ? [`      Tope de Colombia Compra: ${pesos(p.topeAcuerdo.valorUnitario)} ${p.topeAcuerdo.aplicaIva ? "más IVA" : "sin IVA"}. Está en ${p.topeAcuerdo.referencia}.`] : []),
      );
    });
  });
  if (calculado.aiu && presupuesto.aiu) {
    const { administracion, imprevistos, utilidad, fuente } = presupuesto.aiu;
    const parte = (nombre: string, tasa: number | null, valor: number) => `${nombre} ${tasa === null ? "sin porcentaje" : `${porcentaje(tasa)} (${total(valor, sinDirectos)})`}`;
    lineas.push(
      `AIU de la obra: ${total(calculado.aiu.total, sinDirectos || aiuIncompleto(presupuesto))}. ${parte("Administración", administracion, calculado.aiu.administracion)}, ${parte("imprevistos", imprevistos, calculado.aiu.imprevistos)}, ${parte("utilidad", utilidad, calculado.aiu.utilidad)}, más el IVA de la utilidad. Los imprevistos del AIU no son el rubro contingente. Origen: ${origenCifra(fuente)}.`,
    );
  }
  lineas.push(
    `Total costos directos: ${total(calculado.costosDirectos, sinDirectos)}${sinDirectos ? "" : participacion(calculado.costosDirectos)}.`,
    "",
    "Costos transversales:",
  );

  if (presupuesto.gerencia && calculado.gerencia) lineas.push(...lineasEquipo("Gerencia del proyecto", presupuesto.gerencia, calculado.gerencia));
  else lineas.push("- Sin gerencia.");
  if (presupuesto.interventoria && calculado.interventoria) {
    lineas.push(...lineasEquipo("Interventoría", presupuesto.interventoria, calculado.interventoria));
  } else lineas.push("- Sin interventoría.");
  lineas.push(
    presupuesto.polizas
      ? `- Pólizas, con IVA: ${total(calculado.polizas.total, presupuesto.polizas.valor === null)}. Origen: ${origenCifra(presupuesto.polizas.fuente)}.`
      : "- Sin pólizas.",
    presupuesto.encargoFiduciario
      ? `- Encargo fiduciario: ${total(calculado.encargoFiduciario, presupuesto.encargoFiduciario.valorMensual === null || presupuesto.encargoFiduciario.meses === null)} (${cifra(presupuesto.encargoFiduciario.valorMensual)} al mes por ${presupuesto.encargoFiduciario.meses ?? "sin"} meses). Origen: ${origenCifra(presupuesto.encargoFiduciario.fuente)}.`
      : "- Sin encargo fiduciario.",
    `- Rubro contingente: ${total(calculado.contingente, sinDirectos)}, el ${porcentaje(presupuesto.porcentajeContingente)} de los costos directos.`,
    `Total costos transversales: ${total(calculado.subtotalTransversales, totalIncompleto)}${participacion(calculado.subtotalTransversales)}.`,
    `Gastos financieros: el ${porcentaje(TARIFA_GMF)} del subtotal general.`,
  );

  lineas.push(...lineasRiesgos(presupuesto));

  const alertas = alertasPresupuesto({
    presupuesto,
    cronograma,
    opcion: datos.opcion,
    fase: datos.fase,
    tipologia: datos.tipologia,
    costoEstimado: datos.costoEstimado ?? null,
    alcance: datos.alcance,
  });
  lineas.push(
    "",
    alertas.length > 0
      ? `Lo que el código encontró pendiente o fuera de norma:\n${alertas.map((a) => `- [${a.severidad}] ${a.mensaje}`).join("\n")}`
      : "El código no encontró cifras pendientes ni reglas de los anexos incumplidas.",
  );

  const actividades = cronograma?.actividades ?? [];
  if (actividades.length > 0) {
    const componentes = new Map(presupuesto.componentes.map((c) => [c.id, c.nombre]));
    lineas.push("", "Cronograma (los meses se cuentan desde el mes 0, como en la plantilla, y cada mes tiene 4 semanas):");
    for (const etapa of ETAPAS_CRONOGRAMA) {
      const deEtapa = actividades.filter((a) => a.etapa === etapa);
      if (deEtapa.length === 0) continue;
      lineas.push(`${ETAPAS[etapa]}:`);
      for (const a of deEtapa) {
        const componente = a.componenteId ? componentes.get(a.componenteId) : undefined;
        lineas.push(
          `- ${a.nombre} (${a.responsable}): mes ${mesDe(a.inicio)} a mes ${mesDe(finDe(a) - 1)}, ${plural(a.semanas, "semana", "semanas")}` +
            `${componente ? `. Componente: ${componente}` : ""}.`,
        );
      }
    }
  } else {
    lineas.push("", "No hay cronograma.");
  }

  return lineas.join("\n");
}
