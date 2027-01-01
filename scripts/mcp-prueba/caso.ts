import type {
  CapituloDocumento, Cronograma, EquipoCosteado, ModeloMga, NuevoProyecto, PartidaPresupuesto, PerfilIdea, Presupuesto, RespuestaComprobacion, Veredicto,
} from "@/db/schema";
import type { ArchivoCaso } from "./archivos";

export type RequisitoCaso = {
  codigo: string;
  /** Lo que dejó Hugo, con sus errores. */
  hugo: Veredicto;
  justificacion: string;
  soportes?: string[];
  falta?: string;
  /** La pregunta, lo que respondió Hugo y lo que dice de verdad el expediente. */
  comprobaciones?: { pregunta: string; condicion?: string; hugo: RespuestaComprobacion; evidencia: string; verdad: RespuestaComprobacion }[];
  /** Solo en los que no llevan comprobaciones. */
  verdad?: Veredicto;
};

/** Un proyecto inventado con su expediente, lo que hizo Hugo y los errores puestos a propósito. */
export type Caso = {
  id: string;
  proyecto: NuevoProyecto;
  archivos: ArchivoCaso[];
  /** Lo que está en la carpeta de Drive y todavía no se ha copiado. */
  enDrive: ArchivoCaso[];
  idea: PerfilIdea;
  requisitos: RequisitoCaso[];
  presupuesto: Presupuesto;
  cronograma: Cronograma;
  modelo: ModeloMga;
  capitulos: CapituloDocumento[];
  /** Los errores plantados, en palabras. Se escriben antes de correr nada. */
  plantados: string[];
};

export const parrafos = (id: string, ...textos: string[]): CapituloDocumento => ({
  id,
  bloques: textos.map((texto) => ({ tipo: "parrafo", texto })),
  apartados: [],
});

const delExpediente = (referencia: string) => ({ origen: "expediente" as const, referencia, fecha: null });

export const partida = (
  id: string, concepto: string, unidad: string, cantidad: number, valorUnitario: number, soporteCantidad: string, soportePrecio: string, otra: Partial<PartidaPresupuesto> = {},
): PartidaPresupuesto => ({
  id, concepto, unidad, cantidad, valorUnitario, aplicaIva: true, flete: 0, cantidadEstimada: false,
  fuenteCantidad: delExpediente(soporteCantidad), fuentePrecio: delExpediente(soportePrecio), ...otra,
});

export const fuente = delExpediente;

export const sinRespaldo = (valor: number) => ({ valor, respaldo: { tipo: "sin_respaldo" as const, nota: null }, actualizadoPor: null, actualizadoEn: "2026-12-20T12:00:00.000Z" });

/** Un contrato de una sola persona, sin factor ni viáticos. */
export const equipo = (id: string, rol: string, valorMensual: number, dedicacion: number, meses: number, soporte: string): EquipoCosteado => ({
  integrantes: [{ id, rol, perfil: "Profesional con experiencia en proyectos de inversión", dedicacion, valorMensual, meses, fuente: delExpediente(soporte) }],
  factorMultiplicador: 1, logisticos: { concepto: "", valorUnitario: null, cantidad: null }, porcentajeAdministracion: 0, porcentajeUtilidad: 0, fuente: null,
});
