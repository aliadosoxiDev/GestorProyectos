import type { SeveridadObservacion } from "@/db/schema/ideaciones";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";

/**
 * La coherencia del modelo, comprobada por el código y no por un modelo de
 * lenguaje: que cada causa tenga un objetivo que la atienda, cada objetivo un
 * producto, cada producto su indicador, sus actividades, su componente del
 * presupuesto y sus sitios, y que las cifras de población no se contradigan
 * (`docs/planes/2026-12-marco-logico-y-coherencia.md`, Comprobaciones de
 * coherencia). `revisarReferencias` ya garantiza que ningún id cuelga: aquí
 * se juzga lo que falta, no lo que está roto.
 *
 * Los códigos de producto e indicador se comprueban contra el catálogo del
 * DNP cuando se consultó (`catalogo` no es null).
 */

export type CodigoCoherencia =
  | "sin_problema"
  | "sin_causas"
  | "causa_sin_objetivo"
  | "sin_objetivo_general"
  | "sin_objetivos"
  | "objetivo_sin_producto"
  | "producto_sin_objetivo"
  | "producto_sin_indicador"
  | "indicador_sin_meta"
  | "producto_sin_actividades"
  | "producto_sin_componente"
  | "componente_sin_producto"
  | "producto_sin_sitio"
  | "sitio_fuera_del_proyecto"
  | "sin_poblacion_objetivo"
  | "objetivo_supera_afectada"
  | "beneficiarios_superan_objetivo"
  | "producto_sin_codigo"
  | "codigo_producto_inexistente"
  | "codigo_producto_no_vigente"
  | "indicador_sin_codigo"
  | "indicador_ajeno_al_producto"
  | "sin_indicador_principal"
  | "sin_alternativa"
  | "sin_alternativa_seleccionada"
  | "alternativa_sin_costo"
  | "alternativa_sin_motivo"
  | "necesidad_sin_cifras"
  | "necesidad_sin_deficit"
  | "sin_riesgos"
  | "sin_riesgo_proposito"
  | "riesgo_sin_mitigacion"
  | "sin_operacion"
  | "operacion_sin_costo"
  | "beneficio_sin_cifras"
  | "fuente_sin_valor"
  | "metas_vigencia_no_cuadran"
  | "focalizacion_sin_cifra"
  | "focalizacion_supera_objetivo";

/** Un producto del catálogo del DNP con sus indicadores, como lo consulta `obtenerProductosDnp`. */
export type ProductoDnp = {
  codigo: string;
  nombre: string;
  vigente: boolean;
  indicadores: { codigo: string; nombre: string; principal: boolean }[];
};

export type ObservacionModelo = {
  codigo: CodigoCoherencia;
  severidad: SeveridadObservacion;
  detalle: string;
  /** Qué cambiar, dicho para el equipo. */
  sugerencia: string;
  /** El elemento del modelo al que se refiere, si es uno. */
  refId: string | null;
};

export type ContextoCoherencia = {
  /** Municipios de la ficha del proyecto. Vacío si cubre todo el departamento. */
  municipios: readonly string[];
  presupuesto: Presupuesto | null;
  /**
   * Los productos del catálogo del DNP con los códigos que usa el modelo
   * (`codigosDnp`). Un código que no está no existe en el catálogo. Null si
   * no se consultó: no se comprueban los códigos.
   */
  catalogo?: ReadonlyMap<string, ProductoDnp> | null;
};

/** Los códigos de producto del DNP que usa el modelo, para consultarlos en el catálogo. */
export function codigosDnp(modelo: ModeloMga): string[] {
  return [...new Set(modelo.preparacion.productos.flatMap((p) => (p.codigoDnp ? [p.codigoDnp] : [])))];
}

const ORDEN: Record<SeveridadObservacion, number> = { alta: 0, media: 1, baja: 2 };

/** Las observaciones del modelo, de la más grave a la más leve. Vacío si es coherente. */
export function revisarCoherencia(modelo: ModeloMga, contexto: ContextoCoherencia): ObservacionModelo[] {
  const observaciones = [
    ...identificacion(modelo),
    ...cadenaDeValor(modelo, contexto),
    ...(contexto.catalogo ? codigosDelCatalogo(modelo, contexto.catalogo) : []),
    ...sitios(modelo, contexto),
    ...poblacion(modelo),
    ...preparacion(modelo),
    ...programacion(modelo),
  ];
  return observaciones.sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad]);
}

/** Si alguna observación impide dar el modelo por coherente. */
export function hayObservacionesAltas(observaciones: readonly ObservacionModelo[]): boolean {
  return observaciones.some((o) => o.severidad === "alta");
}

const obs = (codigo: CodigoCoherencia, severidad: SeveridadObservacion, detalle: string, sugerencia: string, refId: string | null = null): ObservacionModelo => ({
  codigo,
  severidad,
  detalle,
  sugerencia,
  refId,
});

function identificacion({ identificacion: ident }: ModeloMga): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  if (!ident.problema.enunciado.trim()) {
    resultado.push(obs("sin_problema", "alta", "El modelo no tiene problema central.", "Definir el problema central en el árbol de problemas."));
  }
  const directas = ident.causas.filter((c) => c.padreId === null);
  if (directas.length === 0) {
    resultado.push(obs("sin_causas", "alta", "El árbol de problemas no tiene causas directas.", "Identificar las causas directas del problema."));
  }
  if (!ident.objetivoGeneral.trim()) {
    resultado.push(obs("sin_objetivo_general", "alta", "El modelo no tiene objetivo general.", "Definir el objetivo general en el árbol de objetivos."));
  }
  if (ident.objetivosEspecificos.length === 0) {
    resultado.push(obs("sin_objetivos", "alta", "El modelo no tiene objetivos específicos.", "Definir un objetivo específico por cada causa directa."));
    return resultado;
  }
  const atendidas = new Set(ident.objetivosEspecificos.flatMap((o) => o.causaIds));
  for (const causa of directas) {
    if (!atendidas.has(causa.id)) {
      resultado.push(
        obs("causa_sin_objetivo", "alta", `Ningún objetivo específico atiende la causa "${causa.texto}".`, "Atar la causa al objetivo que la atiende o agregar ese objetivo.", causa.id),
      );
    }
  }
  return resultado;
}

function cadenaDeValor({ identificacion: ident, preparacion }: ModeloMga, { presupuesto }: ContextoCoherencia): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  const productos = preparacion.productos;
  const conProducto = new Set(productos.flatMap((p) => (p.objetivoId ? [p.objetivoId] : [])));
  for (const objetivo of ident.objetivosEspecificos) {
    if (!conProducto.has(objetivo.id)) {
      resultado.push(
        obs("objetivo_sin_producto", "alta", `El objetivo "${objetivo.texto}" no tiene producto.`, "Atar el producto que lo cumple o agregarlo a la cadena de valor.", objetivo.id),
      );
    }
  }

  const componentes = presupuesto?.componentes ?? [];
  for (const p of productos) {
    if (!p.objetivoId) resultado.push(obs("producto_sin_objetivo", "media", `El producto "${p.nombre}" no dice qué objetivo atiende.`, "Atarlo a su objetivo específico.", p.id));
    if (p.indicadores.length === 0) {
      resultado.push(obs("producto_sin_indicador", "media", `El producto "${p.nombre}" no tiene indicador.`, "Agregar el indicador de producto con su meta.", p.id));
    }
    for (const i of p.indicadores) {
      if (i.meta.valor === null) resultado.push(obs("indicador_sin_meta", "media", `El indicador "${i.nombre}" no tiene meta.`, "Fijar la meta del indicador.", i.id));
    }
    if (p.actividades.length === 0) {
      resultado.push(obs("producto_sin_actividades", "media", `El producto "${p.nombre}" no tiene actividades.`, "Programar sus actividades en el cronograma.", p.id));
    }
    if (componentes.length > 0 && !p.componenteId) {
      resultado.push(obs("producto_sin_componente", "media", `Ningún componente del presupuesto costea el producto "${p.nombre}".`, "Atarlo al componente que lo costea.", p.id));
    }
  }

  const costeados = new Set(productos.flatMap((p) => (p.componenteId ? [p.componenteId] : [])));
  for (const c of componentes) {
    if (!costeados.has(c.id)) {
      resultado.push(
        obs("componente_sin_producto", "media", `El componente "${c.nombre}" del presupuesto no corresponde a ningún producto.`, "Volver a armar el modelo o atar el componente a su producto.", c.id),
      );
    }
  }
  return resultado;
}

function codigosDelCatalogo({ preparacion }: ModeloMga, catalogo: ReadonlyMap<string, ProductoDnp>): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  for (const p of preparacion.productos) {
    if (!p.codigoDnp) {
      resultado.push(obs("producto_sin_codigo", "media", `El producto "${p.nombre}" no tiene código del catálogo del DNP.`, "Elegir el producto del catálogo que corresponde.", p.id));
      continue;
    }
    const delCatalogo = catalogo.get(p.codigoDnp);
    if (!delCatalogo) {
      resultado.push(
        obs("codigo_producto_inexistente", "alta", `El código ${p.codigoDnp} del producto "${p.nombre}" no existe en el catálogo del DNP.`, "Corregir el código con el catálogo vigente.", p.id),
      );
      continue;
    }
    if (!delCatalogo.vigente) {
      resultado.push(
        obs("codigo_producto_no_vigente", "media", `El producto ${p.codigoDnp} (${delCatalogo.nombre}) ya no está en el catálogo vigente.`, "Cambiarlo por el producto que lo reemplaza en el catálogo.", p.id),
      );
    }
    const propios = new Map(delCatalogo.indicadores.map((i) => [i.codigo, i]));
    for (const i of p.indicadores) {
      if (!i.codigoDnp) {
        resultado.push(obs("indicador_sin_codigo", "media", `El indicador "${i.nombre}" no tiene código del catálogo.`, `Elegir uno de los indicadores del producto ${p.codigoDnp}.`, i.id));
      } else if (!propios.has(i.codigoDnp)) {
        resultado.push(
          obs("indicador_ajeno_al_producto", "media", `El indicador ${i.codigoDnp} no es del producto ${p.codigoDnp} en el catálogo.`, `Elegir uno de los indicadores del producto ${p.codigoDnp}.`, i.id),
        );
      }
    }
    const principal = delCatalogo.indicadores.find((i) => i.principal);
    if (principal && p.indicadores.length > 0 && !p.indicadores.some((i) => i.codigoDnp === principal.codigo)) {
      resultado.push(
        obs("sin_indicador_principal", "media", `El producto "${p.nombre}" no lleva su indicador principal (${principal.codigo}, ${principal.nombre}).`, "Agregar el indicador principal del catálogo.", p.id),
      );
    }
  }
  return resultado;
}

function sitios({ sitios, preparacion }: ModeloMga, { municipios }: ContextoCoherencia): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  if (sitios.length > 0) {
    for (const p of preparacion.productos) {
      if (p.sitioIds.length === 0) {
        resultado.push(obs("producto_sin_sitio", "media", `El producto "${p.nombre}" no dice en qué sitios se entrega.`, "Atarlo a sus sedes o sitios de intervención.", p.id));
      }
    }
  }
  if (municipios.length > 0) {
    for (const s of sitios) {
      if (!municipios.includes(s.municipio)) {
        resultado.push(
          obs("sitio_fuera_del_proyecto", "alta", `El sitio "${s.nombre}" está en ${s.municipio}, que no es un municipio del proyecto.`, "Corregir el municipio del sitio o agregarlo a la ficha.", s.id),
        );
      }
    }
  }
  return resultado;
}

const cifra = (n: number) => n.toLocaleString("es-CO");

function poblacion({ identificacion: ident, sitios }: ModeloMga): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  const objetivo = ident.poblacion.objetivo.valor;
  const afectada = ident.poblacion.afectada.valor;
  if (objetivo === null) {
    resultado.push(obs("sin_poblacion_objetivo", "media", "Falta la población objetivo.", "Fijar cuántas personas atiende el proyecto y de dónde sale la cifra."));
    return resultado;
  }
  if (afectada !== null && objetivo > afectada) {
    resultado.push(
      obs(
        "objetivo_supera_afectada",
        "alta",
        `La población objetivo (${cifra(objetivo)}) es mayor que la afectada (${cifra(afectada)}).`,
        "La población objetivo es parte de la afectada. Revisar las dos cifras.",
      ),
    );
  }
  const beneficiarios = sitios.flatMap((s) => (s.beneficiarios.valor === null ? [] : [s.beneficiarios.valor]));
  const suma = beneficiarios.reduce((a, b) => a + b, 0);
  if (beneficiarios.length > 0 && suma > objetivo) {
    resultado.push(
      obs(
        "beneficiarios_superan_objetivo",
        "media",
        `Los beneficiarios de los sitios suman ${cifra(suma)}, más que la población objetivo (${cifra(objetivo)}).`,
        "Revisar los beneficiarios por sitio o la población objetivo.",
      ),
    );
  }
  return resultado;
}

/**
 * La preparación (fase 6 del plan del modelo MGA): alternativas, necesidades,
 * riesgos, operación y beneficios. Avisa lo que falta para la MGA, pero
 * nada es grave: un proyecto armado antes no tenía dónde ponerlo, y los
 * controles de radicación solo bloquean con observaciones graves.
 */
function preparacion({ preparacion: prep }: ModeloMga): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  const conProductos = prep.productos.length > 0;

  if (prep.alternativas.length === 0) {
    resultado.push(obs("sin_alternativa", "media", "El modelo no tiene la alternativa de solución.", "Agregar la alternativa del proyecto y las que se descartaron, con su motivo."));
  } else if (!prep.alternativas.some((a) => a.seleccionada)) {
    resultado.push(obs("sin_alternativa_seleccionada", "media", "Ninguna alternativa está elegida como la del proyecto.", "Elegir la alternativa que se formula."));
  }
  for (const a of prep.alternativas) {
    if (a.seleccionada) continue;
    if (a.costoInversion.valor === null) {
      resultado.push(obs("alternativa_sin_costo", "baja", `La alternativa "${a.nombre}" no tiene costo de inversión.`, "Fijar su costo estimado para compararla con la del proyecto.", a.id));
    }
    if (!a.motivo) resultado.push(obs("alternativa_sin_motivo", "baja", `La alternativa "${a.nombre}" no dice por qué se descartó.`, "Escribir el motivo.", a.id));
  }

  for (const n of prep.necesidades) {
    const completos = n.serie.filter((s) => s.oferta.valor !== null && s.demanda.valor !== null);
    if (n.serie.length === 0 || completos.length < n.serie.length) {
      resultado.push(obs("necesidad_sin_cifras", "media", `La necesidad "${n.bien}" no tiene oferta y demanda en todos sus años.`, "Fijar la oferta y la demanda de cada año, con su fuente.", n.id));
    }
    if (completos.length > 0 && completos.every((s) => s.demanda.valor! <= s.oferta.valor!)) {
      resultado.push(
        obs("necesidad_sin_deficit", "media", `En "${n.bien}" la oferta cubre la demanda todos los años: no hay déficit que atender.`, "Revisar las cifras de oferta y demanda o el bien que se mide.", n.id),
      );
    }
  }

  if (conProductos && prep.riesgos.length === 0) {
    resultado.push(obs("sin_riesgos", "media", "El modelo no tiene riesgos.", "Identificar los riesgos del objetivo general, de los productos y de las actividades, con su mitigación."));
  } else if (prep.riesgos.length > 0 && !prep.riesgos.some((r) => r.nivel === "proposito")) {
    resultado.push(obs("sin_riesgo_proposito", "baja", "Ningún riesgo es del objetivo general.", "Agregar al menos un riesgo del objetivo general."));
  }
  for (const r of prep.riesgos) {
    if (!r.mitigacion) resultado.push(obs("riesgo_sin_mitigacion", "media", `El riesgo "${r.descripcion}" no tiene medidas de mitigación.`, "Escribir cómo se mitiga.", r.id));
  }

  if (conProductos && !prep.operacion) {
    resultado.push(obs("sin_operacion", "media", "No dice quién opera y mantiene lo que deja el proyecto.", "Fijar el responsable de la operación y el mantenimiento y su costo anual."));
  } else if (prep.operacion && prep.operacion.costoAnual.valor === null) {
    resultado.push(obs("operacion_sin_costo", "baja", "Falta el costo anual de operación y mantenimiento.", "Fijarlo con su fuente, o en cero si no hay costo."));
  }

  for (const b of prep.beneficios) {
    if (b.serie.length === 0 || b.serie.some((s) => s.cantidad.valor === null || s.valorUnitario.valor === null)) {
      resultado.push(obs("beneficio_sin_cifras", "baja", `El beneficio "${b.descripcion}" no tiene cantidad y valor en todos sus años.`, "Fijar la cantidad y el valor unitario de cada año.", b.id));
    }
  }
  return resultado;
}

/**
 * La programación (fase 7): las metas por vigencia suman la meta del
 * indicador, cada fuente dice cuánto aporta y ninguna categoría de
 * focalización pasa de la población objetivo. Que las fuentes sumen el valor
 * total del proyecto lo revisa `features/evaluacion-economica`, que calcula el
 * presupuesto. Como la preparación, avisa y no bloquea.
 */
function programacion({ programacion: prog, preparacion: prep, identificacion: ident }: ModeloMga): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  for (const f of prog.fuentes) {
    if (f.valor.valor === null) {
      resultado.push(obs("fuente_sin_valor", "baja", `La fuente "${f.entidad}" de ${f.vigencia} no dice cuánto aporta.`, "Fijar su aporte en pesos.", f.id));
    }
  }
  for (const i of prep.productos.flatMap((p) => p.indicadores)) {
    const metas = prog.metasPorVigencia.filter((m) => m.indicadorId === i.id);
    if (metas.length === 0 || i.meta.valor === null) continue;
    const suma = metas.reduce((a, m) => a + m.meta, 0);
    if (Math.abs(suma - i.meta.valor) > 1e-6) {
      resultado.push(
        obs(
          "metas_vigencia_no_cuadran",
          "media",
          `Las metas por vigencia de "${i.nombre}" suman ${cifra(suma)} y la meta del indicador es ${cifra(i.meta.valor)}.`,
          "Ajustar las metas por vigencia o la meta del indicador.",
          i.id,
        ),
      );
    }
  }
  const objetivo = ident.poblacion.objetivo.valor;
  for (const f of prog.focalizacion) {
    if (f.beneficiarios.valor === null) {
      resultado.push(obs("focalizacion_sin_cifra", "baja", `La focalización "${f.categoria}" no tiene beneficiarios.`, "Fijar cuántos beneficiarios son de esa categoría.", f.id));
    } else if (objetivo !== null && f.beneficiarios.valor > objetivo) {
      resultado.push(
        obs(
          "focalizacion_supera_objetivo",
          "media",
          `La focalización "${f.categoria}" (${cifra(f.beneficiarios.valor)}) pasa de la población objetivo (${cifra(objetivo)}).`,
          "Una categoría de focalización es parte de la población objetivo. Revisar las dos cifras.",
          f.id,
        ),
      );
    }
  }
  return resultado;
}
