import "server-only";
import type { Presupuesto, Cronograma } from "@/db/schema";
import type { InsumosPresupuesto } from "../data/obtener-insumos-presupuesto";
import type { AlcancePresupuesto } from "../domain/alcance-presupuesto";
import type { PropuestaPresupuesto } from "../domain/propuesta";
import type { PropuestaCronograma } from "../domain/propuesta-cronograma";
import type { revisarRepetidos } from "./revisar-repetidos";
import { randomUUID } from "node:crypto";
import {
  cotejarPrecios,
  observacionesDobleConteo,
  observacionPaquetesConSusPartes,
  observacionPreciosSinComprobar,
  paquetesConSusPartes,
  partesDelDesglose,
  preciosSinComprobar,
} from "@/features/presupuesto/domain/cotejo-precios";
import { corregirIvaDeCotizaciones, elegirCotizaciones } from "@/features/presupuesto/domain/cotizaciones";
import { conservarCronogramaDelEquipo, conservarEdicionesDelEquipo } from "@/features/presupuesto/domain/conservar-ediciones";
import { conservarEstimados } from "@/features/presupuesto/domain/conservar-estimados";
import { guardarPresupuesto } from "@/features/presupuesto/data/guardar-presupuesto";
import { hoyEnColombia } from "@/features/presupuesto/domain/fecha";
import { observacionesDelAlcance } from "@/features/presupuesto/domain/alcance-presupuesto";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import {
  observacionAiu,
  observacionPreciosSinDocumento,
  presupuestoDePropuesta,
  reutilizarPreciosCalculados,
  esCapituloDeObra,
  itemsSinDocumento,
  observacionSinPresupuestar,
  obraSinPrecio,
  sinPresupuestar,
} from "@/features/presupuesto/domain/propuesta";
import { observacionPosiblesRepetidos, observacionRepetidos, quitarRepetidos } from "@/features/presupuesto/domain/repetidos";
import { completarMeses, cronogramaDePropuesta } from "@/features/presupuesto/domain/propuesta-cronograma";
import { cronogramaSchema, presupuestoSchema } from "@/features/presupuesto/schemas";
import { sustentarContingente } from "@/features/presupuesto/domain/riesgos";
import { cotizarAcuerdoMarco } from "@/features/presupuesto/server/cotizar-acuerdo-marco";
import { obtenerModeloMga } from "@/features/mga/data/obtener-modelo-mga";
import { admiteHonorariosDeReferencia } from "@/features/catalogos/tipologias";
import { ACUERDO_MARCO } from "@/lib/ai/herramientas/acuerdos-marco";

type Uso = { entrada: number; salida: number };
export async function prepararPropuesta(
  insumos: InsumosPresupuesto,
  alcance: AlcancePresupuesto | null,
  resultado: { propuesta: PropuestaPresupuesto; modelo: string; omitidos: string[]; usage: Uso },
  revisar: (presupuesto: Presupuesto) => ReturnType<typeof revisarRepetidos>,
) {
  const fecha = hoyEnColombia();
  const conHonorarios = admiteHonorariosDeReferencia(insumos.proyecto.tipologia);
  const textos = insumos.documentos.map((d) => ({ nombre: d.nombre, texto: d.texto?.texto ?? null }));
  const documentos = insumos.documentos.map((d) => d.nombre);
  const cotejada = cotejarPrecios(resultado.propuesta, textos);
  const conIva = corregirIvaDeCotizaciones(
    presupuestoDePropuesta(cotejada, {
      anterior: insumos.anterior,
      documentos,
      textos,
      alcance,
      fecha,
      nuevoId: randomUUID,
    }),
    textos,
  );
  const revision = await revisar(conIva.presupuesto);
  const { presupuesto: sinRepetidos, repetidos } = quitarRepetidos(
    conIva.presupuesto,
    // Lo que prueba el desglose de la oferta va primero: no depende del modelo.
    [...partesDelDesglose(conIva.presupuesto, textos), ...revision.pares],
    resultado.propuesta.observaciones,
  );
  const fuera = new Set(repetidos.map((r) => r.concepto));
  const propuesta = { ...cotejada, componentes: cotejada.componentes.map((c) => ({ ...c, partidas: c.partidas.filter((p) => !fuera.has(p.concepto)) })) };
  const elegido = elegirCotizaciones(sinRepetidos, insumos.proyecto.lineaInversion);
  const presupuesto = reutilizarPreciosCalculados(
    insumos.anterior,
    elegido.presupuesto,
    // Los del acuerdo marco de antes de cotizar con el simulador no guardaron su ítem: se buscan otra vez.
    (p) => esCapituloDeObra(p) || (!p.codigoAcuerdo && !!p.fuentePrecio?.referencia?.startsWith(ACUERDO_MARCO.catalogo)),
    conHonorarios,
  );
  return {
    presupuesto,
    faltan: [
      // Con los repetidos: están en su paquete y no hay que pedirlos otra vez.
      ...sinPresupuestar(cotejada),
      ...itemsSinDocumento(propuesta, documentos),
      ...preciosSinComprobar(propuesta, textos).map((i) => `${i} (el precio no aparece en el documento citado)`),
      // Si el AIU no cuadra con el del documento, a la obra le falta o le sobra algo.
      ...observacionAiu(propuesta, elegido.presupuesto, documentos).map(
        () =>
          "La obra y su AIU: pasa los porcentajes y valores del documento, marca llevaAiu en cada ítem de obra y pon cada sede o tramo una sola vez, con el valor propio de cada capítulo",
      ),
      ...paquetesConSusPartes(presupuesto, textos).map(
        ({ paquete, partes }) =>
          `"${paquete}" es una oferta completa y también pusiste aparte ${partes.join(", ")}: si el paquete ya los trae, déjalos solo en él y pon a los proveedores que cotizan una parte en sus cotizaciones, con alcance parcial`,
      ),
      ...obraSinPrecio(elegido.presupuesto).map((i) => `${i} (el valor del capítulo está en el presupuesto del ingeniero)`),
    ],
    conHonorarios,
    lugar: { departamento: insumos.proyecto.departamento, municipios: insumos.proyecto.municipios },
    fecha,
    observaciones: [
      ...observacionesDelAlcance(presupuesto, alcance),
      ...observacionSinPresupuestar(resultado.propuesta),
      ...observacionRepetidos(repetidos),
      ...observacionPosiblesRepetidos(presupuesto, resultado.propuesta.observaciones),
      ...observacionPreciosSinDocumento(propuesta, documentos),
      ...conIva.observaciones,
      ...elegido.observaciones,
      ...observacionesDobleConteo(presupuesto, textos),
      ...observacionPaquetesConSusPartes(presupuesto, textos),
      ...observacionPreciosSinComprobar(propuesta, textos),
      ...observacionAiu(propuesta, elegido.presupuesto, documentos),
      ...resultado.propuesta.observaciones,
    ],
    modelo: resultado.modelo,
    omitidos: resultado.omitidos,
    usage: { entrada: resultado.usage.entrada + revision.usage.entrada, salida: resultado.usage.salida + revision.usage.salida },
  };
}
type Preparado = Awaited<ReturnType<typeof prepararPropuesta>>;
export function prepararCronograma(insumos: InsumosPresupuesto, propuesto: Pick<Preparado, "presupuesto" | "fecha">, propuesta: PropuestaCronograma) {
  return cronogramaDePropuesta(propuesta, {
    anterior: insumos.cronogramaAnterior,
    presupuesto: propuesto.presupuesto,
    documentos: insumos.documentos.map((d) => d.nombre),
    fecha: propuesto.fecha,
    nuevoId: randomUUID,
  });
}
export async function integrarEquipo(
  proyectoId: string,
  presupuesto: Presupuesto,
  propuesta: Cronograma,
  ubicacion: Preparado["lugar"],
  alcance: AlcancePresupuesto | null,
) {
  const valido = presupuestoSchema.parse(presupuesto);
  const cronogramaValido = cronogramaSchema.parse(propuesta);
  const sitios = (await obtenerModeloMga(proyectoId))?.modelo?.sitios ?? [];
  const lugar = { ...ubicacion, municipioDeSitio: new Map(sitios.map((s) => [s.id, s.municipio])) };
  const actual = await obtenerPresupuesto(proyectoId);
  // Los meses vacíos se llenan con el cronograma que queda, con lo que el equipo haya cambiado.
  const cronograma = conservarCronogramaDelEquipo(actual?.cronograma ?? null, cronogramaValido);
  const nuevo = completarMeses(valido, cronograma);
  // Lo del equipo se queda, y los estimados que pidió, solo donde la corrida dejó el vacío.
  const conservado = actual?.presupuesto ? conservarEstimados(actual.presupuesto, conservarEdicionesDelEquipo(actual.presupuesto, nuevo, alcance)) : nuevo;
  // El simulador va al final: el proveedor depende de todo el pedido, con las cantidades que dejó el equipo.
  return { actual, cronograma, cotizado: cotizarAcuerdoMarco(conservado, lugar) };
}
type Guardado = Parameters<typeof guardarPresupuesto>[0];
type Integrado = Awaited<ReturnType<typeof integrarEquipo>>;
type Valoracion = { matriz: Presupuesto["riesgos"] | null; observaciones: string[] } | null;

export function cerrarArmado({ actual, cronograma, cotizado }: Integrado, valoracion: Valoracion, observaciones: string[]) {
  // Si la matriz falló, sigue la anterior con las cifras nuevas.
  const riesgos = valoracion ? (valoracion.matriz ?? actual?.presupuesto?.riesgos) : undefined;
  const presupuesto = sustentarContingente({ ...cotizado.presupuesto, ...(riesgos && { riesgos }) });
  return { presupuesto, cronograma, observaciones: [...observaciones, ...cotizado.observaciones, ...(valoracion?.observaciones ?? [])] };
}

export function finalizarArmado(
  proyectoId: string,
  integrado: Integrado,
  valoracion: Valoracion,
  observaciones: string[],
  corrida: Omit<NonNullable<Guardado["corrida"]>, "observaciones">,
  condicion: Pick<Guardado, "soloSiArma">,
) {
  const cierre = cerrarArmado(integrado, valoracion, observaciones);
  return guardarPresupuesto({
    proyectoId,
    presupuesto: cierre.presupuesto,
    cronograma: cierre.cronograma,
    version: integrado.actual?.version ?? 0,
    editadoPor: null,
    ...condicion,
    corrida: { ...corrida, observaciones: cierre.observaciones },
  });
}
