import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { CodigoCoherencia } from "./coherencia";
import type { RutaDato } from "./operaciones";

/** Los cuatro módulos de la MGA Web, en su orden. */
export type ModuloMga = "identificacion" | "preparacion" | "evaluacion" | "programacion";

/** El módulo donde se corrige cada observación de coherencia. */
const DE_OBSERVACION: Record<CodigoCoherencia, ModuloMga> = {
  sin_problema: "identificacion",
  sin_magnitud: "identificacion",
  sin_causas: "identificacion",
  sin_indirectas: "identificacion",
  causa_sin_objetivo: "identificacion",
  sin_objetivo_general: "identificacion",
  sin_objetivos: "identificacion",
  sin_indicador_objetivo: "identificacion",
  sin_poblacion_objetivo: "identificacion",
  sin_poblacion_afectada: "identificacion",
  objetivo_supera_afectada: "identificacion",
  sin_caracteristicas: "identificacion",
  caracteristica_supera_objetivo: "identificacion",
  sin_participantes: "identificacion",
  sin_beneficiario: "identificacion",
  participante_incompleto: "identificacion",
  faltan_participantes: "identificacion",
  participante_por_confirmar: "identificacion",
  sin_alternativa: "identificacion",
  sin_alternativa_seleccionada: "identificacion",
  alternativa_sin_costo: "identificacion",
  alternativa_sin_motivo: "identificacion",
  objetivo_sin_producto: "preparacion",
  producto_sin_objetivo: "preparacion",
  producto_sin_indicador: "preparacion",
  indicador_sin_meta: "preparacion",
  meta_distinta_alcance: "preparacion",
  producto_sin_actividades: "preparacion",
  producto_sin_componente: "preparacion",
  componente_sin_producto: "preparacion",
  producto_sin_sitio: "preparacion",
  sitio_fuera_del_proyecto: "preparacion",
  sitio_sin_coordenadas: "preparacion",
  beneficiarios_superan_objetivo: "preparacion",
  producto_sin_codigo: "preparacion",
  codigo_producto_inexistente: "preparacion",
  codigo_producto_no_vigente: "preparacion",
  indicador_sin_codigo: "preparacion",
  indicador_ajeno_al_producto: "preparacion",
  sin_indicador_principal: "preparacion",
  producto_repetido: "preparacion",
  producto_fuera_de_linea: "preparacion",
  sin_necesidades: "preparacion",
  necesidad_sin_cifras: "preparacion",
  necesidad_sin_deficit: "preparacion",
  sin_riesgos: "preparacion",
  sin_riesgo_proposito: "preparacion",
  sin_riesgo_producto: "preparacion",
  sin_riesgo_actividad: "preparacion",
  riesgo_sin_mitigacion: "preparacion",
  riesgo_sin_supuesto: "preparacion",
  sin_operacion: "preparacion",
  operacion_sin_costo: "preparacion",
  beneficio_sin_cifras: "preparacion",
  sin_analisis_tecnico: "preparacion",
  sin_factores_localizacion: "preparacion",
  sin_fuentes: "programacion",
  fuente_sin_valor: "programacion",
  metas_vigencia_no_cuadran: "programacion",
  focalizacion_sin_cifra: "programacion",
  focalizacion_supera_objetivo: "programacion",
  sin_indicador_gestion: "programacion",
  // Junta los del objetivo general y los de gestión: los indicadores son de Programación en la MGA Web.
  seguimiento_incompleto: "programacion",
};

/** El módulo donde está cada cifra. Un indicador de seguimiento depende de si mide el objetivo general o la gestión. */
const DE_CIFRA: Record<Exclude<RutaDato["dato"], "meta_seguimiento">, ModuloMga> = {
  magnitud: "identificacion",
  poblacion_afectada: "identificacion",
  poblacion_objetivo: "identificacion",
  caracteristica: "identificacion",
  costo_alternativa: "identificacion",
  beneficiarios: "preparacion",
  meta: "preparacion",
  oferta: "preparacion",
  demanda: "preparacion",
  costo_operacion: "preparacion",
  beneficio_cantidad: "preparacion",
  beneficio_valor: "preparacion",
  fuente: "programacion",
  focalizacion: "programacion",
};

function moduloDeCifra(ruta: RutaDato, modelo: ModeloMga | undefined): ModuloMga {
  if (ruta.dato !== "meta_seguimiento") return DE_CIFRA[ruta.dato];
  return modelo?.programacion.indicadoresGestion?.some((i) => i.id === ruta.id) ? "programacion" : "identificacion";
}

type ConPendientes = {
  fila: { modelo: ModeloMga } | null | undefined;
  coherencia: { codigo: CodigoCoherencia }[];
  pendientes: { ruta: RutaDato }[];
};

/** La vista del modelo con solo las observaciones y las cifras por revisar de un módulo. */
export function vistaDelModulo<T extends ConPendientes>(vista: T, modulo: ModuloMga): T {
  return {
    ...vista,
    coherencia: vista.coherencia.filter((o) => DE_OBSERVACION[o.codigo] === modulo),
    pendientes: vista.pendientes.filter((p) => moduloDeCifra(p.ruta, vista.fila?.modelo) === modulo),
  };
}
