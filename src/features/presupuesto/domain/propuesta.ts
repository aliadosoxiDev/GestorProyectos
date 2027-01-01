import { z } from "zod";
import type {
  AiuPresupuesto,
  ComponentePresupuesto,
  EquipoCosteado,
  FuenteCifra,
  IntegranteEquipo,
  PartidaPresupuesto,
  Presupuesto,
} from "@/db/schema";
import { bienDePropuesta, ponerCantidadesDelAlcance, type AlcancePresupuesto } from "./alcance-presupuesto";
import { calcularPresupuesto, TARIFA_IVA } from "./calculo";
import { citaDelExpediente } from "./cita-expediente";
import { cotizacionesDePropuesta, precioSinIva } from "./cotizaciones";
import { pesos, porcentaje } from "./pesos";
import { repartirPorMunicipio } from "./reparto-municipios";

/**
 * Lo que propone el agente presupuestador y cómo se vuelve presupuesto. El
 * modelo dice qué partidas hay, con sus cifras y de dónde las sacó. El código
 * pone los ids, el origen de cada cifra y la fecha, y decide qué precios
 * faltan por buscar. Así el modelo no inventa ids ni marca como del equipo
 * algo que el equipo no escribió.
 */

/* -------------------------------------------------------------------------- */
/*                         Lo que lee y entrega el modelo                     */
/* -------------------------------------------------------------------------- */

const idAnterior = z
  .string()
  .nullable()
  .describe("El id del mismo elemento en el presupuesto anterior, si te lo dieron y es el mismo. null si es nuevo.");

const referencia = (que: string) =>
  z
    .string()
    .nullable()
    .describe(
      `De dónde sale ${que}: el nombre exacto del documento del expediente con la hoja, la fila o la página, o la norma con su página. null si no sale de ninguno.`,
    );

/** Hugo copia el precio y dice cómo trae el IVA. La cuenta la hace el código: al descontarlo él, se equivocaba en los dos sentidos. */
const ivaDelPrecio = z
  .enum(["aparte", "incluido", "no_paga"])
  .describe(
    'Cómo trata el IVA el documento. "aparte" si se suma después: dice "más IVA", "adicionar IVA", "no incluye IVA", o lo suma tras un subtotal. "incluido" si el precio ya lo trae: "IVA incluido". "no_paga" solo si el bien o el proveedor está exento o excluido, o si es obra con AIU. Un bien al que hay que adicionarle el IVA es "aparte", nunca "no_paga".',
  );

const partidaPropuestaSchema = z.object({
  id: idAnterior,
  concepto: z.string().describe("El ítem como lo nombra el documento de donde sale, o un nombre corto y preciso."),
  unidad: z.string().describe("Unidad de medida: Unidad, m2, m3, ml, Global, Mes..."),
  cantidad: z.number().nullable().describe("null si no hay de dónde sacarla."),
  cantidadEstimada: z
    .boolean()
    .describe("true si la cantidad sale de los productos de la ficha o de un supuesto tuyo, y no de estudios, diseños ni un presupuesto recibido."),
  referenciaCantidad: referencia("la cantidad"),
  bienDelAlcance: z
    .string()
    .nullable()
    .describe("Si te dieron el alcance vigente y este ítem lleva una unidad por cada unidad de uno de sus bienes, el nombre de ese bien, copiado de la lista del alcance. No es el nombre del componente del presupuesto ni el del producto. null si no hay alcance o el ítem se cuenta de otra forma."),
  tablaPorMunicipio: z
    .object({
      documento: z.string().describe("Nombre exacto del archivo."),
      columnaMunicipio: z.string().describe("Encabezado de la columna con el municipio."),
      columnaCantidad: z.string().nullable().describe("Encabezado de la columna con las unidades de este ítem. null si es una por fila."),
    })
    .nullable()
    .describe("La tabla del expediente que dice cuántas unidades van a cada municipio o sede. No cuentes tú: el código suma. null si no hay."),
  valorUnitario: z
    .number()
    .nullable()
    .describe("Valor unitario en pesos colombianos, tal como lo trae el documento, sin quitarle ni sumarle IVA. Solo si está en un documento del expediente. null si hay que buscarlo."),
  referenciaPrecio: referencia("el valor unitario"),
  iva: ivaDelPrecio,
  llevaAiu: z
    .boolean()
    .describe("true si es obra y su precio es costo directo, sin administración, imprevistos ni utilidad: el código le suma el AIU. false en suministros, dotaciones, servicios y planes que el presupuesto del ingeniero deja fuera de la base del AIU."),
  cotizaciones: z
    .array(
      z.object({
        proveedor: z.string().describe("Empresa que cotiza. Para el precio de Colombia Compra o del acuerdo marco escribe Colombia Compra Eficiente."),
        valorUnitario: z.number().describe("Valor unitario por la misma unidad del ítem, tal como lo trae la cotización, sin quitarle ni sumarle IVA."),
        iva: ivaDelPrecio,
        diferencia: z
          .string()
          .nullable()
          .describe("En qué se diferencia de lo que pide el ítem: un bien, programa o servicio que no trae, o que trae de más. Máximo 15 palabras, sin cifras ni páginas. null si es igual."),
        alcance: z
          .enum(["completo", "parcial"])
          .describe(
            'Según la diferencia. "parcial" solo si no trae un bien, programa o servicio que el ítem pide, como los equipos sin el software. "completo" en los demás casos: traer de más, otra marca, otra garantía, otra forma de pago, estar vencida o no incluir matrícula ni seguros no la hacen parcial. La oferta que cubre todo el ítem es completa aunque integre otras cosas en el precio.',
          ),
        referencia: z.string().describe("Nombre exacto del documento del expediente con su página."),
      }),
    )
    .describe("Si el expediente trae dos o más cotizaciones de este ítem, todas, también la que pusiste en valorUnitario. También el precio de Colombia Compra del ítem si un documento lo trae, aunque haya una sola cotización. Lista vacía si solo hay una o ninguna."),
  precioIncluyeEntrega: z.boolean().describe("true si la cotización de donde sale el precio ya incluye el transporte o la entrega en el sitio."),
  flete: z.number().describe("Flete del ítem completo en pesos, no por unidad. 0 si el precio ya incluye la entrega o si nadie lo cotiza."),
});

const integrantePropuestoSchema = z.object({
  id: idAnterior,
  rol: z.string().describe("Cargo en el equipo: director, residente, especialista, profesional de apoyo..."),
  perfil: z.string().describe("Formación y experiencia que pide el cargo."),
  dedicacion: z.number().describe("Fracción del tiempo, de 0 a 1. 0.5 es medio tiempo."),
  valorMensual: z.number().nullable().describe("Honorarios o salario mensual en pesos. Solo si está en el expediente. null si hay que buscarlo."),
  meses: z.number().nullable().describe("Meses que trabaja en el proyecto. null si el expediente no los fija: salen del cronograma."),
  referencia: referencia("el valor mensual y los meses"),
});

const equipoPropuestoSchema = z.object({
  integrantes: z.array(integrantePropuestoSchema),
  factorMultiplicador: z.number().nullable().describe("Factor multiplicador sobre el personal. null si ni el expediente ni la norma lo fijan."),
  logisticos: z.object({
    concepto: z.string().describe("Gastos logísticos del equipo: viajes, transporte, viáticos. Cadena vacía si no hay."),
    valorUnitario: z.number().nullable(),
    cantidad: z.number().nullable(),
  }),
  porcentajeAdministracion: z.number().nullable().describe("En fracción: 0.08 es 8 %. null si ni el expediente ni la norma lo fijan."),
  porcentajeUtilidad: z.number().nullable().describe("Solo en interventoría, en fracción. null en gerencia."),
  referencia: referencia("el factor multiplicador, los logísticos y los porcentajes"),
});

export const propuestaPresupuestoSchema = z.object({
  alcance: z
    .string()
    .describe("Qué presupuestas, en una o dos frases: los estudios y diseños que faltan (prefactibilidad) o el proyecto completo (factibilidad)."),
  porPresupuestar: z
    .array(z.string())
    .describe("Antes de armar los componentes, cada bien, obra, servicio o estudio que hay que pagar según la ficha y las cotizaciones, con el nombre que llevará como ítem. Si una oferta trae tres máquinas, son tres. Sin gerencia, interventoría, pólizas ni fiducia. Todos deben salir después como ítem."),
  componentes: z.array(
    z.object({
      id: idAnterior,
      nombre: z.string().describe("El producto de la alternativa, con el nombre de la ficha o del expediente."),
      partidas: z.array(partidaPropuestaSchema),
    }),
  ),
  aiu: z
    .object({
      porcentajeAdministracion: z.number().nullable(),
      valorAdministracion: z.number().nullable(),
      porcentajeImprevistos: z.number().nullable(),
      valorImprevistos: z.number().nullable(),
      porcentajeUtilidad: z.number().nullable(),
      valorUtilidad: z.number().nullable(),
      referencia: referencia("el AIU"),
    })
    .nullable()
    .describe("Administración, imprevistos y utilidad de la obra, con el porcentaje en fracción y el valor en pesos que trae el presupuesto del ingeniero, sin el IVA de la utilidad. Cifras en null si hay obra y el expediente no las trae. null si no hay obra."),
  gerencia: equipoPropuestoSchema.nullable().describe("null si no va (en Convenio, cuando la entidad no la pide)."),
  interventoria: equipoPropuestoSchema.nullable().describe("null si no va (en Convenio, cuando la entidad no la pide)."),
  polizas: z
    .object({ valor: z.number().nullable().describe("Sin IVA, en pesos."), referencia: referencia("el valor") })
    .nullable()
    .describe("Pólizas de gerencia e interventoría. null si no van."),
  encargoFiduciario: z
    .object({
      valorMensual: z.number().nullable(),
      meses: z.number().nullable().describe("null si el expediente no los fija: salen del cronograma."),
      referencia: referencia("el valor"),
    })
    .nullable()
    .describe("Comisión de la fiducia. null si no va."),
  porcentajeContingente: z.number().describe("Rubro contingente en fracción de los costos directos: 0.05 es 5 %."),
  referenciaContingente: referencia("el porcentaje del contingente"),
  observaciones: z
    .array(z.string())
    .describe("Lo que el equipo debe saber: diferencias de un presupuesto recibido con sus propias sumas, datos que faltan, supuestos que hiciste."),
});

export type PropuestaPresupuesto = z.infer<typeof propuestaPresupuestoSchema>;

/** Lo que devuelve la búsqueda de precios, por cada elemento que se le pidió. */
export const preciosEncontradosSchema = z.object({
  precios: z.array(
    z.object({
      id: z.string().describe("El id del elemento, tal como venía en la lista."),
      valor: z.number().describe("Valor unitario o mensual en pesos colombianos, como lo trae la página."),
      incluyeIva: z.boolean().describe("true si el valor de la página ya incluye el IVA."),
      url: z.string().describe("URL exacta de la página de donde sale, tal como apareció en tus búsquedas."),
      fecha: z.string().nullable().describe("Fecha del precio o de la publicación si la página la trae. null si no."),
    }),
  ),
});

export type PreciosEncontrados = z.infer<typeof preciosEncontradosSchema>;

/** Un precio ya cotejado. El código del acuerdo marco lo pone el código, no el modelo. */
export type PrecioBuscado = PreciosEncontrados["precios"][number] & { codigoAcuerdo?: string };

/* -------------------------------------------------------------------------- */
/*                          De la propuesta al presupuesto                    */
/* -------------------------------------------------------------------------- */

/** Ids que ya existían: el modelo solo puede reutilizar estos, una vez cada uno. */
export function asignadorDeIds(validos: Iterable<string>, nuevoId: () => string) {
  const libres = new Set(validos);
  return (propuesto: string | null) => {
    if (propuesto && libres.delete(propuesto)) return propuesto;
    return nuevoId();
  };
}

export const fuenteCifra = (origen: FuenteCifra["origen"], ref: string | null, fecha: string): FuenteCifra => ({
  origen,
  referencia: ref?.trim() || null,
  // La fecha de lo que trae el expediente es la del documento, que no se conoce aquí.
  fecha: origen === "calculado" ? fecha : null,
});

/** Diferencia que se le perdona a un porcentaje impreso con dos decimales frente a su valor en pesos. */
const REDONDEO_PORCENTAJE = 0.0006;

/**
 * El AIU que propone el modelo. El presupuesto del ingeniero imprime el
 * porcentaje redondeado (19,97 %) y el valor exacto: si los dos coinciden
 * sobre la obra del presupuesto, la fracción sale del valor, y el AIU da lo
 * mismo que el documento.
 */
function convertirAiu(propuesto: PropuestaPresupuesto["aiu"], componentes: ComponentePresupuesto[], ctx: Contexto): AiuPresupuesto | null {
  if (!propuesto?.referencia && !componentes.some((c) => c.partidas.some((p) => p.llevaAiu))) return null;
  const delExpediente = ctx.delExpediente(propuesto?.referencia ?? null);
  const base = componentes.some((c) => c.partidas.some((p) => p.llevaAiu && (p.valorUnitario === null || p.cantidad === null))) ? 0 : baseAiu(componentes);
  const exacto = (porcentajeImpreso: number | null, enPesos: number | null) => {
    // Sin documento no hay AIU: no se ponen porcentajes de memoria.
    if (!delExpediente) return null;
    const impreso = fraccion(porcentajeImpreso);
    const calculado = base > 0 && noNegativo(enPesos) !== null ? enPesos! / base : null;
    if (impreso === null) return calculado !== null && calculado <= 1 ? calculado : null;
    return calculado !== null && Math.abs(calculado - impreso) <= REDONDEO_PORCENTAJE ? calculado : impreso;
  };
  return {
    administracion: exacto(propuesto?.porcentajeAdministracion ?? null, propuesto?.valorAdministracion ?? null),
    imprevistos: exacto(propuesto?.porcentajeImprevistos ?? null, propuesto?.valorImprevistos ?? null),
    utilidad: exacto(propuesto?.porcentajeUtilidad ?? null, propuesto?.valorUtilidad ?? null),
    fuente: delExpediente ? fuenteCifra("expediente", propuesto!.referencia, ctx.fecha) : null,
  };
}

const baseAiu = (componentes: ComponentePresupuesto[]) =>
  calcularPresupuesto({ componentes, gerencia: null, interventoria: null, polizas: null, encargoFiduciario: null, porcentajeContingente: 0, fuenteContingente: null }).aiu?.base ?? 0;

/** Diferencia que se admite entre la base del AIU y la del documento, por los precios redondeados. */
const TOLERANCIA_AIU = 0.001;
/** Con más componentes, probar todas sus combinaciones cuesta demasiado y alguna puede coincidir por azar. */
const MAX_COMPONENTES_POR_COMBINAR = 8;

/**
 * Marca como obra los ítems sobre los que el ingeniero calculó el AIU. Hugo a
 * veces trae bien el AIU y no marca ninguno, o marca uno de más. El valor en
 * pesos entre el porcentaje da la base, y si esa base es la suma de todos los
 * ítems, de todos menos uno o de unos componentes, son esos. Si no, no toca nada.
 */
export function marcarObra(componentes: ComponentePresupuesto[], propuesto: PropuestaPresupuesto["aiu"]): ComponentePresupuesto[] {
  const partes = propuesto && [
    [propuesto.porcentajeAdministracion, propuesto.valorAdministracion],
    [propuesto.porcentajeImprevistos, propuesto.valorImprevistos],
    [propuesto.porcentajeUtilidad, propuesto.valorUtilidad],
  ];
  const tasa = partes?.reduce((s, [t]) => s + (fraccion(t) ?? NaN), 0) ?? NaN;
  const base = (partes?.reduce((s, [, v]) => s + (noNegativo(v) ?? NaN), 0) ?? NaN) / tasa;
  if (!Number.isFinite(base) || base <= 0) return componentes;
  const esLaBase = (n: number) => Math.abs(n - base) / base <= TOLERANCIA_AIU;
  if (esLaBase(baseAiu(componentes))) return componentes;

  const partidas = componentes.flatMap((c) => c.partidas);
  if (partidas.some((p) => p.valorUnitario === null || p.cantidad === null)) return componentes;
  const costo = (p: PartidaPresupuesto) => p.valorUnitario! * p.cantidad! + p.flete;
  const total = partidas.reduce((s, p) => s + costo(p), 0);
  const marcar = (esObra: (p: PartidaPresupuesto, c: ComponentePresupuesto) => boolean) =>
    componentes.map((c) => ({
      ...c,
      partidas: c.partidas.map((p) => {
        const { llevaAiu, ...resto } = p;
        if (esObra(p, c)) return { ...resto, llevaAiu: true, aplicaIva: false };
        return llevaAiu ? resto : p;
      }),
    }));

  if (esLaBase(total)) return marcar(() => true);
  // Un ítem que pesa menos que la tolerancia no se distingue por la suma.
  const sobran = partidas.filter((p) => esLaBase(total - costo(p)));
  if (sobran.length === 1) return marcar((p) => p !== sobran[0]);
  if (componentes.length > MAX_COMPONENTES_POR_COMBINAR) return componentes;
  const sumas = componentes.map((c) => c.partidas.reduce((s, p) => s + costo(p), 0));
  const combinaciones = Array.from({ length: 2 ** componentes.length - 1 }, (_, i) => i + 1).filter((m) => esLaBase(sumas.reduce((s, n, k) => s + (m & (1 << k) ? n : 0), 0)));
  // Con dos combinaciones posibles no se sabe cuál es: lo decide el equipo.
  return combinaciones.length === 1 ? marcar((_, c) => (combinaciones[0] & (1 << componentes.indexOf(c))) !== 0) : componentes;
}

/** Si el expediente trae el AIU de la obra y en el presupuesto no quedó, o quedó a medias: el total sale corto. */
export function aiuSinArmar(propuesta: PropuestaPresupuesto, presupuesto: Presupuesto, documentos: readonly string[]): boolean {
  const traeAiu = propuesta.aiu ? citaDelExpediente(documentos)(propuesta.aiu.referencia) : documentos.some((d) => /(?<!\p{L})AIU(?!\p{L})/u.test(d));
  if (!traeAiu) return false;
  const { administracion, imprevistos, utilidad } = presupuesto.aiu ?? {};
  return administracion == null || imprevistos == null || utilidad == null || !presupuesto.componentes.some((c) => c.partidas.some((p) => p.llevaAiu));
}

/** Avisa si falta el AIU, o si el que calcula el código no da lo que trae el documento: casi siempre es un ítem que sobra o falta en la base. */
export function observacionAiu(propuesta: PropuestaPresupuesto, presupuesto: Presupuesto, documentos: readonly string[] = []): string[] {
  if (aiuSinArmar(propuesta, presupuesto, documentos)) {
    return ["El expediente trae el AIU de la obra y no quedó completo en el presupuesto, así que el total sale bajo. Marca los ítems de obra en la columna de IVA y escribe los tres porcentajes."];
  }
  const aiu = calcularPresupuesto(presupuesto).aiu;
  const { valorAdministracion: a, valorImprevistos: i, valorUtilidad: u } = propuesta.aiu ?? {};
  if (!aiu || !presupuesto.aiu?.fuente || a == null || i == null || u == null) return [];
  const documento = a + i + u;
  const calculado = aiu.administracion + aiu.imprevistos + aiu.utilidad;
  if (documento <= 0 || Math.abs(calculado - documento) / documento <= TOLERANCIA_AIU) return [];
  return [
    `El AIU da ${pesos(calculado)} y el documento trae ${pesos(documento)}, sin el IVA de la utilidad (${porcentaje(TARIFA_IVA)}). Revisa qué ítems llevan AIU y sus cantidades.`,
  ];
}

type Contexto = { fecha: string; nuevoId: () => string; delExpediente: (ref: string | null) => boolean };

const origenDe = (ref: string | null, { delExpediente }: Contexto): FuenteCifra["origen"] =>
  delExpediente(ref) ? "expediente" : "calculado";

const noNegativo = (n: number | null) => (n === null || !Number.isFinite(n) || n < 0 ? null : n);
const fraccion = (n: number | null) => {
  const v = noNegativo(n);
  if (v === null) return null;
  // Un modelo que escribe 8 en vez de 0.08.
  return v > 1 ? (v <= 100 ? v / 100 : null) : v;
};

function convertirEquipo(
  equipo: z.infer<typeof equipoPropuestoSchema> | null,
  anterior: EquipoCosteado | null,
  ctx: Contexto,
): EquipoCosteado | null {
  if (!equipo) return null;
  const { fecha } = ctx;
  const idDe = asignadorDeIds(anterior?.integrantes.map((i) => i.id) ?? [], ctx.nuevoId);
  return {
    integrantes: equipo.integrantes.map((i): IntegranteEquipo => {
      const valorMensual = ctx.delExpediente(i.referencia) ? noNegativo(i.valorMensual) : null;
      return {
        id: idDe(i.id),
        rol: i.rol.trim() || "Sin rol",
        perfil: i.perfil.trim(),
        dedicacion: Math.min(Math.max(fraccion(i.dedicacion) ?? 1, 0.01), 1),
        valorMensual,
        meses: noNegativo(i.meses),
        fuente: fuenteCifra(origenDe(i.referencia, ctx), i.referencia, fecha),
      };
    }),
    factorMultiplicador: noNegativo(equipo.factorMultiplicador),
    logisticos: {
      concepto: equipo.logisticos.concepto.trim(),
      valorUnitario: noNegativo(equipo.logisticos.valorUnitario),
      cantidad: noNegativo(equipo.logisticos.cantidad),
    },
    porcentajeAdministracion: fraccion(equipo.porcentajeAdministracion),
    porcentajeUtilidad: fraccion(equipo.porcentajeUtilidad),
    fuente: fuenteCifra(origenDe(equipo.referencia, ctx), equipo.referencia, fecha),
  };
}

/**
 * El presupuesto que sale de la propuesta del modelo. Los precios que no
 * citan un documento del expediente quedan en null para buscarlos: en este
 * paso solo cuentan los del expediente. Los ids se reutilizan del presupuesto anterior cuando el modelo
 * reconoce el mismo elemento, para que `conservarEdicionesDelEquipo` y
 * `reutilizarPreciosCalculados` los encuentren.
 */
export function presupuestoDePropuesta(
  propuesta: PropuestaPresupuesto,
  {
    anterior,
    documentos,
    textos = [],
    alcance = null,
    fecha,
    nuevoId,
  }: {
    anterior: Presupuesto | null;
    /** Nombres de los documentos del expediente: solo lo que cita uno de ellos es del expediente. */
    documentos: readonly string[];
    /** Su texto extraído, para contar en código lo que va a cada municipio. */
    textos?: readonly { nombre: string; texto: string | null }[];
    /** Las cantidades que confirmó el equipo: mandan sobre las de los documentos. */
    alcance?: AlcancePresupuesto | null;
    fecha: string;
    nuevoId: () => string;
  },
): Presupuesto {
  const ctx: Contexto = { fecha, nuevoId, delExpediente: citaDelExpediente(documentos) };
  const idComponente = asignadorDeIds(anterior?.componentes.map((c) => c.id) ?? [], nuevoId);
  const idPartida = asignadorDeIds(anterior?.componentes.flatMap((c) => c.partidas.map((p) => p.id)) ?? [], nuevoId);

  const propuestos = propuesta.componentes.map(
    (c): ComponentePresupuesto => ({
      id: idComponente(c.id),
      nombre: c.nombre.trim() || "Sin nombre",
      partidas: c.partidas.map((p): PartidaPresupuesto => {
        const cantidad = noNegativo(p.cantidad);
        const porMunicipio = repartirPorMunicipio(textos, p.tablaPorMunicipio, cantidad);
        const cotizaciones = cotizacionesDePropuesta(p.cotizaciones, documentos, nuevoId);
        const delAlcance = bienDePropuesta(alcance, p.bienDelAlcance, p.concepto);
        const conDocumento = !p.cantidadEstimada && ctx.delExpediente(p.referenciaCantidad);
        const impreso = ctx.delExpediente(p.referenciaPrecio) ? noNegativo(p.valorUnitario) : null;
        // El precio de obra con AIU es costo directo: no trae IVA.
        const valorUnitario = impreso === null || p.llevaAiu ? impreso : precioSinIva(impreso, p.iva);
        return {
          id: idPartida(p.id),
          concepto: p.concepto.trim() || "Sin concepto",
          unidad: p.unidad.trim() || "Unidad",
          valorUnitario,
          // El contrato de obra paga IVA sobre la utilidad, no por ítem.
          aplicaIva: p.iva !== "no_paga" && !p.llevaAiu,
          ...(p.llevaAiu && { llevaAiu: true }),
          ...(cotizaciones.length > 0 && { cotizaciones }),
          // Hugo escribía que el precio ya traía la entrega y aun así sumaba el flete.
          flete: p.precioIncluyeEntrega ? 0 : (noNegativo(p.flete) ?? 0),
          ...(!p.precioIncluyeEntrega && p.flete > 0 && "referenciaFlete" in p && typeof p.referenciaFlete === "string" && { fuenteFlete: fuenteCifra("expediente", p.referenciaFlete, fecha) }),
          cantidad,
          cantidadEstimada: cantidad !== null && !conDocumento,
          fuentePrecio: valorUnitario === null ? null : fuenteCifra("expediente", p.referenciaPrecio, fecha),
          ...(porMunicipio && { porMunicipio }),
          ...(delAlcance && { componenteAlcance: delAlcance.nombre }),
          fuenteCantidad: cantidad === null ? null : fuenteCifra(conDocumento ? "expediente" : "calculado", p.referenciaCantidad, fecha),
        };
      }),
    }),
  );

  const polizas = propuesta.polizas
    ? { valor: noNegativo(propuesta.polizas.valor), fuente: fuenteCifra(origenDe(propuesta.polizas.referencia, ctx), propuesta.polizas.referencia, fecha) }
    : null;
  const fiducia = propuesta.encargoFiduciario;
  const encargoFiduciario = fiducia
    ? {
        valorMensual: noNegativo(fiducia.valorMensual),
        meses: noNegativo(fiducia.meses),
        fuente: fuenteCifra(origenDe(fiducia.referencia, ctx), fiducia.referencia, fecha),
      }
    : null;

  // La obra se reconoce con las cantidades del documento del ingeniero: las del alcance van después.
  const componentes = ponerCantidadesDelAlcance(ctx.delExpediente(propuesta.aiu?.referencia ?? null) ? marcarObra(propuestos, propuesta.aiu) : propuestos, alcance);
  const aiu = convertirAiu(propuesta.aiu, componentes, ctx);
  return {
    componentes,
    ...(aiu && { aiu }),
    gerencia: convertirEquipo(propuesta.gerencia, anterior?.gerencia ?? null, ctx),
    interventoria: convertirEquipo(propuesta.interventoria, anterior?.interventoria ?? null, ctx),
    polizas,
    encargoFiduciario,
    porcentajeContingente: fraccion(propuesta.porcentajeContingente) ?? 0,
    fuenteContingente: fuenteCifra(origenDe(propuesta.referenciaContingente, ctx), propuesta.referenciaContingente, fecha),
  };
}

/** Los ítems con precio y sin el documento de donde sale. */
export function itemsSinDocumento(propuesta: PropuestaPresupuesto, documentos: readonly string[]): string[] {
  const delExpediente = citaDelExpediente(documentos);
  return propuesta.componentes.flatMap((c) => c.partidas.filter((p) => noNegativo(p.valorUnitario) && !delExpediente(p.referenciaPrecio)).map((p) => p.concepto));
}

/**
 * Los precios que Hugo dio y no quedaron, porque la referencia no nombra un
 * documento del expediente. Se le dice al equipo: antes desaparecían y el
 * ítem salía con un precio de internet aunque la cotización estuviera cargada.
 */
export function observacionPreciosSinDocumento(propuesta: PropuestaPresupuesto, documentos: readonly string[]): string[] {
  const delExpediente = citaDelExpediente(documentos);
  const sinDocumento = [
    ...itemsSinDocumento(propuesta, documentos),
    ...[propuesta.gerencia, propuesta.interventoria].flatMap((e) => (e?.integrantes ?? []).filter((i) => noNegativo(i.valorMensual) && !delExpediente(i.referencia)).map((i) => i.rol)),
  ].map((nombre) => `"${nombre.trim()}"`);
  if (sinDocumento.length === 0) return [];
  return [
    `Hugo propuso un valor sin decir de qué documento sale, y no se usó: ${sinDocumento.join(", ")}. Si está en el expediente, escríbelo en el presupuesto con su documento.`,
  ];
}

/* -------------------------------------------------------------------------- */
/*                                  Precios                                    */
/* -------------------------------------------------------------------------- */

const calculadoConValor = (f: FuenteCifra | null, valor: number | null) => f?.origen === "calculado" && valor !== null;

/**
 * Al volver a armar, un precio que Hugo ya había buscado no se busca otra
 * vez: si el elemento sigue sin precio del expediente, recupera el anterior
 * con su página y su fecha. Lo que ahora sí trae el expediente lo reemplaza.
 * `vencido` marca los que hay que volver a buscar. Con `conHonorarios` en
 * false no recupera los de gerencia e interventoría: esos van con cotización.
 */
export function reutilizarPreciosCalculados(
  anterior: Presupuesto | null,
  nuevo: Presupuesto,
  vencido: (p: PartidaPresupuesto) => boolean = () => false,
  conHonorarios = true,
): Presupuesto {
  if (!anterior) return nuevo;
  const partidas = new Map(
    anterior.componentes.flatMap((c) => c.partidas.filter((p) => calculadoConValor(p.fuentePrecio, p.valorUnitario) && !vencido(p)).map((p) => [p.id, p])),
  );
  const integrantes = (equipo: EquipoCosteado | null) =>
    new Map((conHonorarios ? (equipo?.integrantes ?? []) : []).filter((i) => calculadoConValor(i.fuente, i.valorMensual)).map((i) => [i.id, i]));

  const recuperarEquipo = (equipo: EquipoCosteado | null, previos: Map<string, IntegranteEquipo>) =>
    equipo && {
      ...equipo,
      integrantes: equipo.integrantes.map((i) => {
        const previo = previos.get(i.id);
        return i.valorMensual === null && previo ? { ...i, valorMensual: previo.valorMensual, fuente: previo.fuente } : i;
      }),
    };

  return {
    ...nuevo,
    componentes: nuevo.componentes.map((c) => ({
      ...c,
      partidas: c.partidas.map((p) => {
        const previa = partidas.get(p.id);
        if (p.valorUnitario !== null || !previa) return p;
        return { ...p, valorUnitario: previa.valorUnitario, aplicaIva: previa.aplicaIva && !p.llevaAiu, fuentePrecio: previa.fuentePrecio, ...(previa.codigoAcuerdo && { codigoAcuerdo: previa.codigoAcuerdo }) };
      }),
    })),
    gerencia: recuperarEquipo(nuevo.gerencia, integrantes(anterior.gerencia)),
    interventoria: recuperarEquipo(nuevo.interventoria, integrantes(anterior.interventoria)),
  };
}

/** Un elemento al que le falta el precio, como se lo pasa el código a la búsqueda. */
export type PrecioPendiente = {
  id: string;
  tipo: "partida" | "integrante";
  /** El ítem o el cargo. */
  nombre: string;
  /** La unidad del ítem, o el perfil del cargo. */
  detalle: string;
  /** El componente, o gerencia o interventoría. */
  grupo: string;
};

/** Ítems y personas sin precio, en el orden del presupuesto. */
export function preciosPendientes(presupuesto: Presupuesto): PrecioPendiente[] {
  const pendientes: PrecioPendiente[] = presupuesto.componentes.flatMap((c) =>
    c.partidas
      // "Cubiertas, global" no se busca en internet: salía a $37.637 un capítulo de cientos de millones.
      .filter((p) => p.valorUnitario === null && !esCapituloDeObra(p))
      .map((p) => ({ id: p.id, tipo: "partida" as const, nombre: p.concepto, detalle: p.unidad, grupo: c.nombre })),
  );
  for (const [grupo, equipo] of [
    ["Gerencia", presupuesto.gerencia],
    ["Interventoría", presupuesto.interventoria],
  ] as const) {
    for (const i of equipo?.integrantes ?? []) {
      if (i.valorMensual === null) pendientes.push({ id: i.id, tipo: "integrante", nombre: i.rol, detalle: i.perfil, grupo });
    }
  }
  return pendientes;
}

/** Lo que lee el equipo cuando los cargos quedan sin valor porque se sustentan con cotizaciones. */
export function observacionCargosPorCotizar(cargos: PrecioPendiente[]): string[] {
  if (cargos.length === 0) return [];
  const grupos = [...new Set(cargos.map((c) => c.grupo.toLowerCase()))].join(" e ");
  return [
    `Falta cotizar ${grupos}: ${cargos.length === 1 ? "un cargo quedó" : `${cargos.length} cargos quedaron`} sin valor mensual. ` +
      "Los honorarios de las gobernaciones solo sirven como precio de referencia en proyectos de mobiliario escolar. " +
      "Pide al menos tres cotizaciones. La solicitud se redacta en la carpeta Certificados. Si el proyecto es de mobiliario escolar, revisa la tipología en su ficha.",
  ];
}

/**
 * Pone en el presupuesto los precios que trajo la búsqueda. Solo entran los
 * de un elemento pendiente, con un valor positivo y una URL que de verdad se
 * consultó (`verificada`). Si la página trae el valor con IVA y el ítem lo
 * paga, el código lo quita: el presupuesto guarda valores sin IVA. Devuelve
 * cuántos se descartaron.
 */
export function aplicarPrecios(
  presupuesto: Presupuesto,
  encontrados: PrecioBuscado[],
  { fecha, verificada }: { fecha: string; verificada: (url: string) => boolean },
): { presupuesto: Presupuesto; descartados: number } {
  const pendientes = new Set(preciosPendientes(presupuesto).map((p) => p.id));
  const validos = new Map<string, PrecioBuscado>();
  let descartados = 0;
  for (const e of encontrados) {
    if (!pendientes.has(e.id) || validos.has(e.id) || !(Number.isFinite(e.valor) && e.valor > 0) || !verificada(e.url)) {
      descartados++;
      continue;
    }
    validos.set(e.id, e);
  }

  const fuenteDe = (e: PreciosEncontrados["precios"][number]): FuenteCifra => ({
    origen: "calculado",
    referencia: e.url.trim(),
    fecha: e.fecha?.trim() || fecha,
  });
  const sinIva = (valor: number, incluyeIva: boolean, aplicaIva: boolean) =>
    Math.round((incluyeIva && aplicaIva ? valor / (1 + TARIFA_IVA) : valor) * 100) / 100;

  const conEquipo = (equipo: EquipoCosteado | null) =>
    equipo && {
      ...equipo,
      integrantes: equipo.integrantes.map((i) => {
        const e = validos.get(i.id);
        return e && i.valorMensual === null ? { ...i, valorMensual: e.valor, fuente: fuenteDe(e) } : i;
      }),
    };

  return {
    presupuesto: {
      ...presupuesto,
      componentes: presupuesto.componentes.map((c) => ({
        ...c,
        partidas: c.partidas.map((p) => {
          const e = validos.get(p.id);
          if (!e || p.valorUnitario !== null) return p;
          return { ...p, valorUnitario: sinIva(e.valor, e.incluyeIva, p.aplicaIva), fuentePrecio: fuenteDe(e), ...(e.codigoAcuerdo && { codigoAcuerdo: e.codigoAcuerdo }) };
        }),
      })),
      gerencia: conEquipo(presupuesto.gerencia),
      interventoria: conEquipo(presupuesto.interventoria),
    },
    descartados,
  };
}

/** Van en su sección y no como ítem, aunque Hugo los anote en la lista. */
const COSTO_TRANSVERSAL = /gerencia|interventor[ií]a|p[oó]liza|fiduci|contingente|gravamen|transversal|\bGMF\b/i;

/** Más largo que esto no es el nombre de un ítem sino una explicación. */
const MAX_NOMBRE_ITEM = 150;

export const raices = (texto: string) =>
  new Set((texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).map((p) => p.slice(0, 7)));

/**
 * Lo que Hugo anotó para presupuestar y no puso como ítem. Con tres máquinas
 * en la misma oferta devolvió solo la primera, y el total salía bajo sin que
 * nadie lo notara. Basta una palabra en común: el nombre puede cambiar.
 */
export function sinPresupuestar(propuesta: Pick<PropuestaPresupuesto, "porPresupuestar" | "componentes">): string[] {
  const items = propuesta.componentes.flatMap((c) => c.partidas.map((p) => raices(p.concepto)));
  // Sin ningún ítem tampoco suele venir la lista, y un presupuesto en cero no puede pasar por completo.
  if (items.length === 0 && propuesta.porPresupuestar.length === 0) return ["Todos los bienes, obras y servicios del proyecto"];
  return propuesta.porPresupuestar.filter((nombre) => {
    const propias = raices(nombre);
    return propias.size > 0 && nombre.length <= MAX_NOMBRE_ITEM && !COSTO_TRANSVERSAL.test(nombre) && !items.some((i) => !i.isDisjointFrom(propias));
  });
}

export function observacionSinPresupuestar(propuesta: Parameters<typeof sinPresupuestar>[0]): string[] {
  const faltan = sinPresupuestar(propuesta);
  return faltan.length ? [`El presupuesto está incompleto: ${faltan.map((f) => `"${f}"`).join(", ")} no quedó como ítem. Agrégalo o vuelve a armar el presupuesto.`] : [];
}

/** Un capítulo de obra, que cuesta lo que sume el presupuesto del ingeniero: no tiene un precio de mercado. */
export const esCapituloDeObra = (p: Pick<PartidaPresupuesto, "llevaAiu" | "unidad">) => !!p.llevaAiu && /^(gl|glb|global|un\.? global)\.?$/i.test(p.unidad.trim());

/** Los capítulos de obra que quedaron sin valor. */
export function obraSinPrecio(presupuesto: Presupuesto): string[] {
  return presupuesto.componentes.flatMap((c) => c.partidas.filter((p) => esCapituloDeObra(p) && p.valorUnitario === null).map((p) => `${p.concepto}, de ${c.nombre}`));
}
