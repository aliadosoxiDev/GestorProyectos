import { integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { timestamps, usuario } from "./columnas";
import { estadoPresupuesto } from "./enums";
import { proyectos } from "./proyectos";

/**
 * De dónde sale una cifra del presupuesto. Lo que trae el expediente manda
 * sobre lo que calcula Hugo, y lo que escribe el equipo no lo pisa nadie al
 * volver a armar (ver `docs/planes/2026-12-presupuesto-y-cronograma-en-estructuracion.md`).
 * `estimado`: Hugo llenó un vacío con un estimado porque el equipo se lo
 * pidió en el hilo. Queda por confirmar: mientras haya uno, el proyecto no
 * pasa a Formulación ni sale el certificado de precios.
 * `alcance`: la cantidad es la del alcance que confirmó el equipo.
 */
export type OrigenCifra = "expediente" | "equipo" | "calculado" | "estimado" | "alcance";

export type FuenteCifra = {
  /** Cuenta que conectó Claude. El origen sigue siendo el documento o el cálculo. */
  claudePor?: string;
  origen: OrigenCifra;
  /**
   * `expediente`: el documento con la fila o la página. `calculado`: la página
   * de precios, la lista oficial o el acuerdo marco. `equipo`: quién la escribió.
   * `estimado`: la base del estimado (procesos parecidos, supuesto de cantidad).
   * `alcance`: el componente y en cuántas sedes va.
   */
  referencia: string | null;
  /** Fecha ISO de la consulta o de la edición. */
  fecha: string | null;
  /** `equipo`: el momento exacto, para saber si fue antes o después de un cambio del alcance. Las ediciones viejas no lo tienen. */
  en?: string;
};

/**
 * Un ítem de un componente, con las columnas de la plantilla de presupuesto:
 * valor total = (valor unitario + IVA) × cantidad + flete. El flete es del
 * ítem completo, no por unidad. Precio y cantidad llevan fuente aparte porque
 * pueden salir de lugares distintos (la cantidad de los estudios y el precio
 * de una cotización, por ejemplo).
 */
export type PartidaPresupuesto = {
  distribucion?: { sitioId: string; cantidad: number }[];
  /** Cuántas unidades van a cada municipio, contadas en una tabla del expediente. Las de los sitios (`distribucion`) mandan. */
  porMunicipio?: { municipio: string; cantidad: number }[];
  /** Ítem del Acuerdo Marco Dotaciones Escolares III del que sale el precio: con él se cotiza en el simulador. */
  codigoAcuerdo?: string;
  id: string;
  concepto: string;
  unidad: string;
  /** Sin IVA. Null mientras nadie lo consiga. */
  valorUnitario: number | null;
  /** Si el ítem paga IVA (19 % del valor unitario). Algunos servicios no lo pagan. */
  aplicaIva: boolean;
  /**
   * Es obra: el AIU se calcula sobre su valor (`Presupuesto.aiu`). Los
   * suministros no lo llevan (Anexos 13 y 23). Un ítem con AIU no paga IVA
   * propio: el de la obra va solo sobre la utilidad.
   */
  llevaAiu?: boolean;
  flete: number;
  cantidad: number | null;
  /** La cantidad salió de los productos de la ficha, no de estudios ni de un presupuesto recibido. */
  cantidadEstimada: boolean;
  fuentePrecio: FuenteCifra | null;
  fuenteFlete?: FuenteCifra;
  fuenteCantidad: FuenteCifra | null;
  /** El componente del alcance que cuenta este ítem. Su cantidad sale de ahí. */
  componenteAlcance?: string;
  /** Lo que el equipo había puesto antes de que cambiara el alcance, por si lo quiere recuperar. */
  cantidadDesplazada?: Pick<PartidaPresupuesto, "cantidad" | "distribucion"> & { fuente: FuenteCifra };
  /** Quién cotizó el precio que lleva, si había varias cotizaciones. */
  proveedor?: string;
  /** Las demás cotizaciones del ítem que trae el expediente, para que el equipo pueda cambiar de proveedor. */
  cotizaciones?: CotizacionPartida[];
  /** El precio de Colombia Compra que trae el estudio de mercado del expediente. Es un tope, no una oferta: el ministerio no acepta un valor mayor. */
  topeAcuerdo?: Pick<CotizacionPartida, "valorUnitario" | "aplicaIva" | "referencia">;
};

/** Una cotización de un ítem que no es la que se usa. El valor va sin IVA, como el del ítem. */
export type CotizacionPartida = {
  id: string;
  proveedor: string;
  valorUnitario: number;
  aplicaIva: boolean;
  /** Si cubre lo mismo que pide el proyecto. Una que cubre menos no se compara por precio. */
  cumple: boolean;
  /** Por qué no cumple, o lo que el equipo debe saber de ella. */
  motivo: string | null;
  /** El documento del expediente con su página. */
  referencia: string;
};

/**
 * Administración, imprevistos y utilidad del contrato de obra, en fracción de
 * los ítems con `llevaAiu`. Hace parte de los costos directos (Anexos 13 y 23)
 * y sus imprevistos no son el rubro contingente.
 */
export type AiuPresupuesto = {
  administracion: number | null;
  imprevistos: number | null;
  utilidad: number | null;
  fuente: FuenteCifra | null;
};

/** Un componente del presupuesto: en la plantilla, un objetivo específico o producto. */
export type ComponentePresupuesto = { id: string; nombre: string; partidas: PartidaPresupuesto[] };

/** Una persona del equipo de gerencia o de interventoría. Su costo es dedicación × valor mensual × meses. */
export type IntegranteEquipo = {
  id: string;
  rol: string;
  perfil: string;
  /** Fracción del tiempo, de 0 a 1 (la plantilla la muestra como porcentaje). */
  dedicacion: number;
  valorMensual: number | null;
  meses: number | null;
  fuente: FuenteCifra | null;
};

/**
 * Gerencia o interventoría costeadas por personal, como piden los Anexos 13 y
 * 23: no son un porcentaje del proyecto. Los porcentajes van en fracción.
 * En gerencia, `porcentajeAdministracion` incluye la utilidad y se aplica sobre
 * personal más logísticos. En interventoría, administración y utilidad se
 * aplican sobre el personal (fórmulas de las hojas de la plantilla).
 */
export type EquipoCosteado = {
  integrantes: IntegranteEquipo[];
  factorMultiplicador: number | null;
  logisticos: { concepto: string; valorUnitario: number | null; cantidad: number | null };
  porcentajeAdministracion: number | null;
  /** Solo en interventoría. */
  porcentajeUtilidad: number | null;
  fuente: FuenteCifra | null;
};

/** Qué se hace con un evento de la matriz de riesgos del rubro contingente (Anexo 7 de OXI-R). */
export type TratamientoRiesgo = "no_aplica" | "cubierto" | "contingente";

/** Nivel de probabilidad o de impacto: 1 bajo, 2 medio, 3 alto. */
export type NivelContingente = 1 | 2 | 3;

/** Un evento valorado. El evento y su familia los fija el Anexo 7 (`features/presupuesto/domain/riesgos.ts`). */
export type EventoValorado = {
  id: string;
  tratamiento: TratamientoRiesgo;
  /** Solo si el tratamiento es `contingente`. */
  probabilidad: NivelContingente | null;
  impacto: NivelContingente | null;
  /** Qué lo cubre, o la razón con su acción preventiva y su responsable. */
  razon: string;
};

/**
 * Un sumando del costo eventual de una familia: una cifra del presupuesto por
 * una cantidad. `base` es la clave de esa cifra (`partida:<id>`,
 * `mes:interventoria`...), así el valor cambia con el presupuesto. Con base
 * `monto`, `cantidad` son pesos que trae un documento del expediente.
 */
export type SumandoContingente = { base: string; cantidad: number; supuesto: string };

/** La matriz de riesgos que sustenta el rubro contingente. Solo guarda supuestos: los valores los calcula el código. */
export type MatrizContingente = {
  eventos: EventoValorado[];
  costos: { familia: string; sumandos: SumandoContingente[] }[];
};

/**
 * El presupuesto con la estructura de la plantilla de Aliados Oxi
 * (`15. Plantilla Presupuesto.xlsx`): componentes, costos transversales y
 * gastos financieros. Solo guarda insumos: los valores los calcula
 * `features/presupuesto/domain/calculo.ts`, nunca el modelo.
 */
export type Presupuesto = {
  componentes: ComponentePresupuesto[];
  /** El AIU de la obra. Sin el campo o en null, ningún ítem lo lleva. */
  aiu?: AiuPresupuesto | null;
  /** Null si no se incluye (en Convenio, cuando la entidad no la pide). */
  gerencia: EquipoCosteado | null;
  interventoria: EquipoCosteado | null;
  /** Pólizas de los equipos, sin IVA. */
  polizas: { valor: number | null; fuente: FuenteCifra | null } | null;
  encargoFiduciario: { valorMensual: number | null; meses: number | null; fuente: FuenteCifra | null } | null;
  /** Fracción de los costos directos. Los Anexos 13 y 23 permiten hasta el 10 %. */
  porcentajeContingente: number;
  /** De dónde sale el porcentaje: si lo fijó el equipo, volver a armar no lo cambia. */
  fuenteContingente: FuenteCifra | null;
  /** La matriz del Anexo 7 que sustenta el contingente. Solo en Reconstrucción. */
  riesgos?: MatrizContingente;
  /**
   * Ítems que el equipo quitó: Hugo no los vuelve a proponer al volver a
   * armar. Se reconocen por id o por concepto dentro de su componente. Sin el
   * campo, ninguno. Las primeras se guardaron sin componente.
   */
  quitadas?: { id: string; concepto: string; componenteId?: string }[];
};

/** Secciones de la plantilla de cronograma (ver `ETAPAS_CRONOGRAMA` en `features/presupuesto/domain/catalogo.ts`). */
export type EtapaCronograma = "preparacion" | "gerencia" | "interventoria" | "ejecucion" | "cierre";

/**
 * Una actividad del cronograma. Las semanas se cuentan desde 0, que es la
 * semana 1 del mes 0 de la plantilla, y cada mes tiene 4.
 */
export type ActividadCronograma = {
  id: string;
  etapa: EtapaCronograma;
  nombre: string;
  responsable: string;
  inicio: number;
  semanas: number;
  /** El componente del presupuesto que ejecuta. Solo en las actividades propias del proyecto. */
  componenteId: string | null;
  /** De dónde salen las fechas: un cronograma del expediente, el equipo o Hugo. */
  fuente: FuenteCifra | null;
};

export type Cronograma = { actividades: ActividadCronograma[] };

/**
 * El presupuesto y el cronograma de un proyecto, que Hugo arma en
 * Estructuración y el equipo corrige. Una fila por proyecto: volver a armar la
 * reemplaza, respetando lo que escribió el equipo.
 */
export const presupuestos = pgTable(
  "presupuestos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proyectoId: uuid("proyecto_id")
      .notNull()
      .references(() => proyectos.id, { onDelete: "cascade" }),
    estado: estadoPresupuesto("estado").notNull().default("pendiente"),
    /** Null hasta que Hugo lo arme por primera vez. */
    presupuesto: jsonb("presupuesto").$type<Presupuesto>(),
    cronograma: jsonb("cronograma").$type<Cronograma>(),
    /**
     * Sube con cada guardado. Quien guarda dice qué versión leyó, y si
     * alguien guardó en el medio no se pisa su cambio (ver `guardarPresupuesto`).
     */
    version: integer("version").notNull().default(0),
    /** Última persona que lo editó. Null si solo lo ha tocado Hugo. */
    editadoPor: usuario("editado_por"),
    /**
     * Lo que Hugo le dejó dicho al equipo en la última corrida: diferencias de
     * un presupuesto recibido con sus propias sumas, supuestos, datos que faltan.
     */
    observaciones: text("observaciones").array().notNull().default([]),
    /** Documentos del expediente que no cupieron en la última corrida. */
    documentosOmitidos: text("documentos_omitidos").array().notNull().default([]),
    error: text("error"),
    /**
     * Cuándo se pidió la última corrida de Hugo, o cuándo empezó. Una fila que
     * sigue en `armando` mucho después es de una corrida que se perdió
     * (ver `features/presupuesto/domain/estado.ts`).
     */
    armandoDesde: timestamp("armando_desde", { withTimezone: true }),
    modelo: text("modelo"),
    tokensEntrada: integer("tokens_entrada").notNull().default(0),
    tokensSalida: integer("tokens_salida").notNull().default(0),
    finalizadoEn: timestamp("finalizado_en", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex("presupuestos_proyecto_idx").on(t.proyectoId)],
).enableRLS();

export type FilaPresupuesto = typeof presupuestos.$inferSelect;
