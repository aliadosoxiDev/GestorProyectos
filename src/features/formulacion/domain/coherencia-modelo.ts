import type { DocumentoTecnico, ObservacionFormulacion } from "@/db/schema";
import type { CodigoCoherencia, ObservacionModelo } from "@/features/mga/domain/coherencia";

/**
 * Las observaciones del modelo MGA en el dictamen del documento técnico. Las
 * tablas de la cadena de valor, la población y los productos salen del
 * modelo, así que su coherencia la juzga el código, no el validador
 * (`docs/planes/2026-12-modelo-central-mga.md`, fase 4). Van al capítulo donde
 * se ven y con la severidad de la comprobación: una alta impide aprobar el
 * documento, igual que impide declarar el proyecto listo. Se resuelven en el
 * modelo, así que no mandan a redactar otra vez (`origen: "modelo"`).
 */

const CAPITULO: Record<CodigoCoherencia, string> = {
  sin_problema: "problema",
  sin_causas: "problema",
  causa_sin_objetivo: "objetivos",
  sin_objetivo_general: "objetivos",
  sin_objetivos: "objetivos",
  objetivo_sin_producto: "cadena",
  producto_sin_objetivo: "cadena",
  producto_sin_indicador: "cadena",
  indicador_sin_meta: "cadena",
  meta_distinta_alcance: "cadena",
  producto_sin_actividades: "cadena",
  producto_sin_componente: "cadena",
  componente_sin_producto: "cadena",
  producto_sin_codigo: "cadena",
  codigo_producto_inexistente: "cadena",
  codigo_producto_no_vigente: "cadena",
  indicador_sin_codigo: "cadena",
  indicador_ajeno_al_producto: "cadena",
  sin_indicador_principal: "cadena",
  producto_repetido: "cadena",
  producto_fuera_de_linea: "cadena",
  sin_magnitud: "problema",
  sin_poblacion_afectada: "poblacion",
  producto_sin_sitio: "alternativa",
  sitio_fuera_del_proyecto: "alternativa",
  sin_poblacion_objetivo: "poblacion",
  objetivo_supera_afectada: "poblacion",
  beneficiarios_superan_objetivo: "poblacion",
  sin_alternativa: "alternativa",
  sin_alternativa_seleccionada: "alternativa",
  alternativa_sin_costo: "alternativa",
  alternativa_sin_motivo: "alternativa",
  sin_necesidades: "diagnostico",
  sin_indirectas: "diagnostico",
  sin_fuentes: "presupuesto",
  necesidad_sin_cifras: "diagnostico",
  necesidad_sin_deficit: "diagnostico",
  sin_riesgos: "riesgos",
  sin_riesgo_proposito: "riesgos",
  riesgo_sin_mitigacion: "riesgos",
  sin_operacion: "sostenibilidad",
  operacion_sin_costo: "sostenibilidad",
  beneficio_sin_cifras: "sostenibilidad",
  fuente_sin_valor: "presupuesto",
  metas_vigencia_no_cuadran: "resultados",
  focalizacion_sin_cifra: "poblacion",
  focalizacion_supera_objetivo: "poblacion",
  sin_participantes: "involucrados",
  sin_beneficiario: "involucrados",
  participante_incompleto: "involucrados",
  faltan_participantes: "involucrados",
  participante_por_confirmar: "involucrados",
  sin_indicador_objetivo: "resultados",
  sin_indicador_gestion: "resultados",
  seguimiento_incompleto: "resultados",
  sin_caracteristicas: "poblacion",
  caracteristica_supera_objetivo: "poblacion",
  sin_riesgo_producto: "riesgos",
  sin_riesgo_actividad: "riesgos",
  riesgo_sin_supuesto: "riesgos",
  sin_analisis_tecnico: "alternativa",
  sin_factores_localizacion: "alternativa",
  sitio_sin_coordenadas: "alternativa",
};

export function observacionesDelModelo(observaciones: readonly ObservacionModelo[]): ObservacionFormulacion[] {
  return observaciones.map((o) => ({
    capitulo: CAPITULO[o.codigo],
    severidad: o.severidad,
    detalle: `Modelo MGA: ${o.detalle}`,
    sugerencia: `${o.sugerencia} Se corrige en el modelo MGA, y el documento toma el cambio al volver a armarse.`,
    origen: "modelo",
  }));
}

/** Los marcadores de cifras que el código no conoce: saldrían tal cual en el PDF. */
export function revisarMarcadores(documento: DocumentoTecnico, desconocidos: (texto: string) => string[]): ObservacionFormulacion[] {
  const observaciones: ObservacionFormulacion[] = [];
  for (const c of documento.capitulos) {
    const textos = [...c.bloques, ...c.apartados.flatMap((a) => a.bloques)].flatMap((b) =>
      b.tipo === "parrafo" ? [b.texto] : b.tipo === "lista" ? b.items : b.tipo === "tabla" ? b.filas.flat() : [],
    );
    const nombres = [...new Set(textos.flatMap(desconocidos))];
    if (nombres.length === 0) continue;
    observaciones.push({
      capitulo: c.id,
      severidad: "media",
      detalle: `El capítulo trae ${nombres.length === 1 ? "un marcador" : "marcadores"} que el código no reemplaza: ${nombres.map((n) => `{{${n}}}`).join(", ")}.`,
      sugerencia: "Usa solo los marcadores de cifras que te dieron, o escribe la cifra con su fuente.",
    });
  }
  return observaciones;
}
