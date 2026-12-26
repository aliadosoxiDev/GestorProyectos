import { z } from "zod";
import type {
  ComponentePresupuesto,
  EquipoCosteado,
  FuenteCifra,
  IntegranteEquipo,
  PartidaPresupuesto,
  Presupuesto,
} from "@/db/schema";
import { TARIFA_IVA } from "./calculo";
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

const partidaPropuestaSchema = z.object({
  id: idAnterior,
  concepto: z.string().describe("El ítem como lo nombra el documento de donde sale, o un nombre corto y preciso."),
  unidad: z.string().describe("Unidad de medida: Unidad, m2, m3, ml, Global, Mes..."),
  cantidad: z.number().nullable().describe("null si no hay de dónde sacarla."),
  cantidadEstimada: z
    .boolean()
    .describe("true si la cantidad sale de los productos de la ficha o de un supuesto tuyo, y no de estudios, diseños ni un presupuesto recibido."),
  referenciaCantidad: referencia("la cantidad"),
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
    .describe("Valor unitario sin IVA, en pesos colombianos. Solo si está en un documento del expediente. null si hay que buscarlo."),
  referenciaPrecio: referencia("el valor unitario"),
  aplicaIva: z.boolean().describe("Si el ítem paga IVA. Los bienes casi siempre. Algunos servicios y bienes exentos no."),
  flete: z.number().describe("Flete del ítem completo en pesos, no por unidad. 0 si no lo trae."),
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
  componentes: z.array(
    z.object({
      id: idAnterior,
      nombre: z.string().describe("El producto de la alternativa, con el nombre de la ficha o del expediente."),
      partidas: z.array(partidaPropuestaSchema),
    }),
  ),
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

const normalizar = (t: string) => t.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]{2,5}$/i, "");

/**
 * Si una referencia nombra un documento del expediente. El modelo también
 * cita la norma o la ficha, y eso no hace a una cifra del expediente: cuenta
 * como de Hugo, con la cita.
 */
export function citaDelExpediente(documentos: readonly string[]) {
  const nombres = documentos.map((d) => normalizar(sinExtension(d))).filter((n) => n.length >= 3);
  return (ref: string | null) => {
    if (!ref?.trim()) return false;
    const texto = normalizar(ref);
    return nombres.some((n) => texto.includes(n));
  };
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
    fecha,
    nuevoId,
  }: {
    anterior: Presupuesto | null;
    /** Nombres de los documentos del expediente: solo lo que cita uno de ellos es del expediente. */
    documentos: readonly string[];
    /** Su texto extraído, para contar en código lo que va a cada municipio. */
    textos?: readonly { nombre: string; texto: string | null }[];
    fecha: string;
    nuevoId: () => string;
  },
): Presupuesto {
  const ctx: Contexto = { fecha, nuevoId, delExpediente: citaDelExpediente(documentos) };
  const idComponente = asignadorDeIds(anterior?.componentes.map((c) => c.id) ?? [], nuevoId);
  const idPartida = asignadorDeIds(anterior?.componentes.flatMap((c) => c.partidas.map((p) => p.id)) ?? [], nuevoId);

  const componentes = propuesta.componentes.map(
    (c): ComponentePresupuesto => ({
      id: idComponente(c.id),
      nombre: c.nombre.trim() || "Sin nombre",
      partidas: c.partidas.map((p): PartidaPresupuesto => {
        const cantidad = noNegativo(p.cantidad);
        const porMunicipio = repartirPorMunicipio(textos, p.tablaPorMunicipio, cantidad);
        const conDocumento = !p.cantidadEstimada && ctx.delExpediente(p.referenciaCantidad);
        const valorUnitario = ctx.delExpediente(p.referenciaPrecio) ? noNegativo(p.valorUnitario) : null;
        return {
          id: idPartida(p.id),
          concepto: p.concepto.trim() || "Sin concepto",
          unidad: p.unidad.trim() || "Unidad",
          valorUnitario,
          aplicaIva: p.aplicaIva,
          flete: noNegativo(p.flete) ?? 0,
          cantidad,
          cantidadEstimada: cantidad !== null && !conDocumento,
          fuentePrecio: valorUnitario === null ? null : fuenteCifra("expediente", p.referenciaPrecio, fecha),
          ...(porMunicipio && { porMunicipio }),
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

  return {
    componentes,
    gerencia: convertirEquipo(propuesta.gerencia, anterior?.gerencia ?? null, ctx),
    interventoria: convertirEquipo(propuesta.interventoria, anterior?.interventoria ?? null, ctx),
    polizas,
    encargoFiduciario,
    porcentajeContingente: fraccion(propuesta.porcentajeContingente) ?? 0,
    fuenteContingente: fuenteCifra(origenDe(propuesta.referenciaContingente, ctx), propuesta.referenciaContingente, fecha),
  };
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
        return { ...p, valorUnitario: previa.valorUnitario, aplicaIva: previa.aplicaIva, fuentePrecio: previa.fuentePrecio, ...(previa.codigoAcuerdo && { codigoAcuerdo: previa.codigoAcuerdo }) };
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
      .filter((p) => p.valorUnitario === null)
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
