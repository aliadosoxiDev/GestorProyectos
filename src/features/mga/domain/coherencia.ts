import type { LineaInversion } from "@/db/schema";
import type { SeveridadObservacion } from "@/db/schema/ideaciones";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import type { Presupuesto } from "@/db/schema/presupuestos";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { contarAlcance, medidaDelAlcance, medidaEnTexto, type AlcanceModelo } from "./alcance-modelo";
import { esDeSectores, sectoresDeLinea } from "@/features/catalogos/sectores-linea";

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
  | "sin_indirectas"
  | "causa_sin_objetivo"
  | "sin_objetivo_general"
  | "sin_objetivos"
  | "objetivo_sin_producto"
  | "producto_sin_objetivo"
  | "producto_sin_indicador"
  | "indicador_sin_meta"
  | "meta_distinta_alcance"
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
  | "producto_repetido"
  | "producto_fuera_de_linea"
  | "sin_magnitud"
  | "sin_poblacion_afectada"
  | "sin_alternativa"
  | "sin_alternativa_seleccionada"
  | "alternativa_sin_costo"
  | "alternativa_sin_motivo"
  | "sin_necesidades"
  | "sin_fuentes"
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
  | "focalizacion_supera_objetivo"
  | "sin_participantes"
  | "sin_beneficiario"
  | "participante_incompleto"
  | "faltan_participantes"
  | "participante_por_confirmar"
  | "sin_indicador_objetivo"
  | "sin_indicador_gestion"
  | "seguimiento_incompleto"
  | "sin_caracteristicas"
  | "caracteristica_supera_objetivo"
  | "sin_riesgo_producto"
  | "sin_riesgo_actividad"
  | "riesgo_sin_supuesto"
  | "sin_analisis_tecnico"
  | "sin_factores_localizacion"
  | "sitio_sin_coordenadas";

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
  /** La línea de inversión de la ficha. Sin ella no se comprueba que el producto y la entidad nacional correspondan. */
  linea?: LineaInversion | null;
  presupuesto: Presupuesto | null;
  /**
   * Los productos del catálogo del DNP con los códigos que usa el modelo
   * (`codigosDnp`). Un código que no está no existe en el catálogo. Null si
   * no se consultó: no se comprueban los códigos.
   */
  catalogo?: ReadonlyMap<string, ProductoDnp> | null;
  /** Las sedes del alcance confirmado. Sin él no se comparan las metas. */
  alcance?: AlcanceModelo | null;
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
    ...metasDelAlcance(modelo, contexto),
    ...(contexto.catalogo ? codigosDelCatalogo(modelo, contexto.catalogo, contexto.linea ?? null) : []),
    ...sitios(modelo, contexto),
    ...poblacion(modelo),
    ...preparacion(modelo),
    ...programacion(modelo),
    ...loQuePideLaMga(modelo, contexto.linea ?? null),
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
  for (const [arbol, nodos] of [["causas", ident.causas], ["efectos", ident.efectos]] as const) {
    if (nodos.length > 0 && nodos.every((n) => n.padreId === null)) {
      resultado.push(
        obs(
          "sin_indirectas",
          "media",
          arbol === "causas" ? "El árbol de problemas no tiene causas indirectas." : "El árbol de problemas no tiene efectos indirectos.",
          arbol === "causas"
            ? "Agregar debajo de cada causa directa lo que la origina, según el diagnóstico."
            : "Agregar debajo de cada efecto directo lo que ocasiona después, según el diagnóstico.",
        ),
      );
    }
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

/** Las metas que cuentan algo del alcance confirmado y dicen otra cifra. */
function metasDelAlcance(modelo: ModeloMga, { alcance, presupuesto }: ContextoCoherencia): ObservacionModelo[] {
  if (!alcance) return [];
  return modelo.preparacion.productos.flatMap((p) =>
    p.indicadores.flatMap((i) => {
      const medida = medidaDelAlcance(i, p, modelo, presupuesto);
      const cuenta = medida && contarAlcance(alcance, medida);
      const { valor, respaldo } = i.meta;
      if (!medida || cuenta === null || valor === null || valor === cuenta) return [];
      const fijada = respaldo.tipo === "con_fuente" || (respaldo.tipo === "confirmado" && !respaldo.alcance);
      return [
        obs(
          "meta_distinta_alcance",
          "media",
          `La meta del indicador "${i.nombre}" es ${cifra(valor)} y el alcance confirmado tiene ${cifra(cuenta)} ${medidaEnTexto(medida)}.`,
          fijada ? "La fijó el equipo o un documento y no cambia sola. Corregirla si es del alcance anterior." : "Volver a armar el modelo para tomarla del alcance.",
          i.id,
        ),
      ];
    }),
  );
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

function codigosDelCatalogo({ preparacion }: ModeloMga, catalogo: ReadonlyMap<string, ProductoDnp>, linea: LineaInversion | null): ObservacionModelo[] {
  const resultado: ObservacionModelo[] = [];
  const sectores = sectoresDeLinea(linea);
  for (const [codigo, iguales] of Map.groupBy(preparacion.productos.filter((p) => p.codigoDnp), (p) => p.codigoDnp!)) {
    if (iguales.length < 2) continue;
    resultado.push(
      obs(
        "producto_repetido",
        "media",
        `${iguales.length} productos del modelo llevan el mismo código ${codigo}: ${nombrar(iguales.map((p) => p.nombre))}.`,
        "En la MGA son un solo producto y cada equipo u obra es una actividad. Juntarlos, también en los componentes del presupuesto. Si atienden objetivos distintos, revisar si esos objetivos son uno solo.",
        iguales[1].id,
      ),
    );
  }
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
    if (linea && !esDeSectores(p.codigoDnp, sectores)) {
      resultado.push(
        obs(
          "producto_fuera_de_linea",
          "media",
          `El producto ${p.codigoDnp} (${delCatalogo.nombre}) no es de la línea de la ficha, ${NOMBRES_LINEA_INVERSION[linea]}.`,
          `Leer la descripción, y no solo el nombre, de los productos de los programas que empiezan por ${sectores.flatMap((s) => s.programas).join(" o ")} y poner el que cubra lo que se entrega. Solo si ninguno lo cubre, el equipo decide si la línea de la ficha es otra.`,
          p.id,
        ),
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

  if (conProductos && prep.necesidades.length === 0) {
    resultado.push(obs("sin_necesidades", "media", "El modelo no tiene el estudio de necesidades.", "Agregar el bien o servicio que hace falta, con su oferta y su demanda por año. Las que no estén en el expediente quedan vacías y se dice a quién pedirlas."));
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
    resultado.push(obs("operacion_sin_costo", "baja", "Falta el costo anual de operación y mantenimiento.", "Fijarlo con su fuente. Si no está en el expediente queda vacío y se dice a quién pedirlo."));
  } else if (prep.operacion?.costoAnual.valor === 0 && prep.operacion.costoAnual.respaldo.tipo === "sin_respaldo") {
    resultado.push(
      obs("operacion_sin_costo", "media", "La operación y el mantenimiento están en cero sin una fuente que lo diga.", "Dejar el costo vacío y decir a quién pedirlo. Que lo pague otra entidad no lo hace cero."),
    );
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
  if (prep.productos.length > 0 && prog.fuentes.length === 0) {
    resultado.push(obs("sin_fuentes", "baja", "El modelo no tiene fuentes de financiación.", "Agregar el aporte del contribuyente por vigencia. Si no se conoce, va como contribuyente por definir."));
  }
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

/** La entidad nacional del sector cuando la ficha no tiene línea: un ministerio, el ICBF o la UNGRD. */
const ENTIDAD_DE_CUALQUIER_SECTOR = /\bmin(isterio|[a-z]+)\b|\bicbf\b|bienestar familiar|\bungrd\b|gestion del riesgo/;

/** Quiénes están en todas las MGA aprobadas que revisamos y cómo se reconocen en el nombre de la entidad. */
const PARTICIPANTES_FIJOS: [string, RegExp][] = [
  ["la entidad territorial", /\b(alcaldia|municipio|gobernacion|distrito|departamento (de|del) )/],
  ["la Agencia de Renovación del Territorio (ART)", /\bart\b|renovacion del territorio/],
  ["el Departamento Nacional de Planeación (DNP)", /\bdnp\b|nacional de planeacion|planeacion nacional/],
];

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Unos nombres entre comillas, a lo sumo tres, y cuántos más hay. */
const nombrar = (nombres: string[]) => `${nombres.slice(0, 3).map((n) => `"${n}"`).join(", ")}${nombres.length > 3 ? ` y ${nombres.length - 3} más` : ""}`;

/**
 * Lo que traen todas las MGA aprobadas que revisamos y los evaluadores
 * observan cuando falta (`docs/planes/2026-12-hugo-cinco-expedientes-mga.md`):
 * participantes con su interés y su contribución, indicadores del objetivo
 * general y de gestión, características de la población, riesgos en los tres
 * niveles con su supuesto, análisis técnico y localización. Solo se pide
 * cuando ya hay productos, y avisa sin bloquear. Lo que se repite por
 * elemento va en una sola observación, para no tapar las demás.
 */
function loQuePideLaMga(modelo: ModeloMga, linea: LineaInversion | null): ObservacionModelo[] {
  const { identificacion: ident, preparacion: prep, programacion: prog, sitios } = modelo;
  if (prep.productos.length === 0) return [];
  const resultado: ObservacionModelo[] = [];

  if (ident.participantes.length === 0) {
    resultado.push(
      obs("sin_participantes", "media", "El modelo no tiene participantes.", "Agregar la entidad territorial, la comunidad beneficiaria, el contribuyente, la entidad nacional de la línea, la Agencia de Renovación del Territorio (ART) y el Departamento Nacional de Planeación (DNP), con su interés y su contribución."),
    );
  } else {
    if (!ident.participantes.some((p) => p.posicion === "beneficiario")) {
      resultado.push(obs("sin_beneficiario", "media", "Ningún participante es beneficiario.", "Agregar la comunidad que recibe el proyecto como beneficiaria."));
    }
    const entidades = ident.participantes.map((p) => sinTildes(p.entidad));
    // Con el producto ya elegido se sabe cuál de las entidades de la línea es la del proyecto.
    const deLaLinea = sectoresDeLinea(linea);
    const delProducto = deLaLinea.filter((s) => prep.productos.some((p) => p.codigoDnp && esDeSectores(p.codigoDnp, [s])));
    const sectores = delProducto.length > 0 ? delProducto : deLaLinea;
    const sector: [string, RegExp] =
      sectores.length > 0
        ? [`la entidad nacional de la línea (${sectores.map((s) => s.entidad).join(" o ")})`, new RegExp(sectores.map((s) => s.patron.source).join("|"))]
        : ["el ministerio o la entidad nacional del sector", ENTIDAD_DE_CUALQUIER_SECTOR];
    const [territorial, ...nacionales] = PARTICIPANTES_FIJOS;
    const faltan = [territorial, sector, ...nacionales].filter(([, patron]) => !entidades.some((e) => patron.test(e))).map(([nombre]) => nombre);
    if (faltan.length > 0) {
      resultado.push(obs("faltan_participantes", "media", `Entre los participantes no está ${faltan.join(", ni ")}.`, "Agregar cada uno con su interés y su contribución."));
    }
    const incompletos = ident.participantes.filter((p) => !p.interes || !p.contribucion);
    if (incompletos.length > 0) {
      resultado.push(
        obs("participante_incompleto", "media", `Falta el interés o la contribución de ${nombrar(incompletos.map((p) => p.entidad))}.`, "Decir qué espera cada uno del proyecto y qué pone o hace.", incompletos[0].id),
      );
    }
  }

  const porConfirmar = ident.participantes.filter((p) => /por (confirmar|definir)/i.test(`${p.entidad} ${p.interes} ${p.contribucion}`));
  if (porConfirmar.length > 0) {
    resultado.push(
      obs("participante_por_confirmar", "media", `Hay datos por confirmar de ${nombrar(porConfirmar.map((p) => p.entidad))}.`, "Preguntarle a cada uno qué aporta y a qué se compromete, y escribirlo.", porConfirmar[0].id),
    );
  }

  const delObjetivo = ident.indicadoresObjetivo ?? [];
  const deGestion = prog.indicadoresGestion ?? [];
  if (delObjetivo.length === 0) {
    resultado.push(
      obs("sin_indicador_objetivo", "media", "El objetivo general no tiene indicador.", "Agregar uno que mida el cambio que busca el proyecto y no lo que entrega, con su meta y su fuente de verificación."),
    );
  }
  if (deGestion.length === 0) {
    resultado.push(
      obs("sin_indicador_gestion", "media", "El proyecto no tiene indicador de gestión.", "Agregar uno que mida cómo se ejecuta, por ejemplo los informes de interventoría realizados, con su meta."),
    );
  }
  const sinMedir = [...delObjetivo, ...deGestion].filter((i) => i.meta.valor === null || !i.verificacion);
  if (sinMedir.length > 0) {
    resultado.push(
      obs("seguimiento_incompleto", "media", `Falta la meta o la fuente de verificación de ${nombrar(sinMedir.map((i) => i.nombre))}.`, "Fijar la meta y el documento con que se comprueba.", sinMedir[0].id),
    );
  }

  if (ident.problema.magnitud.valor === null) {
    resultado.push(obs("sin_magnitud", "baja", "El problema central no tiene magnitud.", "Buscar en el diagnóstico, el inventario y los soportes la cifra que mide el problema hoy, con su unidad y su año. Un dato que solo describe el territorio no lo mide. Si no está, decir a quién se le pide."));
  }
  const { caracteristicas, objetivo } = ident.poblacion;
  if (ident.poblacion.afectada.valor === null) {
    resultado.push(obs("sin_poblacion_afectada", "media", "Falta la población afectada por el problema.", "Buscarla en el diagnóstico. Si el documento da una sola cifra para la población afectada y la objetivo, va en las dos."));
  }
  if (caracteristicas.length === 0) {
    resultado.push(obs("sin_caracteristicas", "baja", "La población objetivo no está caracterizada.", "Agregar cuántas personas hay por edad, por género y por grupo étnico o población vulnerable, con su fuente."));
  }
  const pasadas = caracteristicas.filter((c) => c.valor.valor !== null && objetivo.valor !== null && c.valor.valor > objetivo.valor);
  if (pasadas.length > 0) {
    resultado.push(
      obs("caracteristica_supera_objetivo", "media", `${nombrar(pasadas.map((c) => c.categoria))} pasa de la población objetivo (${cifra(objetivo.valor!)}).`, "Una característica es parte de la población objetivo. Revisar las dos cifras.", pasadas[0].id),
    );
  }

  if (prep.riesgos.length > 0) {
    if (!prep.riesgos.some((r) => r.nivel === "componente")) {
      resultado.push(obs("sin_riesgo_producto", "baja", "Ningún riesgo es de un producto.", "Agregar al menos un riesgo de los productos."));
    }
    if (!prep.riesgos.some((r) => r.nivel === "actividad")) {
      resultado.push(obs("sin_riesgo_actividad", "baja", "Ningún riesgo es de una actividad.", "Agregar al menos un riesgo de las actividades."));
    }
    const sinSupuesto = prep.riesgos.filter((r) => !r.supuesto);
    if (sinSupuesto.length > 0) {
      resultado.push(
        obs(
          "riesgo_sin_supuesto",
          "baja",
          `Falta el supuesto de ${nombrar(sinSupuesto.map((r) => r.descripcion))}.`,
          "Escribir el riesgo como la condición que se debe cumplir. No es la mitigación.",
          sinSupuesto[0].id,
        ),
      );
    }
  }

  if (!prep.analisisTecnico) {
    resultado.push(obs("sin_analisis_tecnico", "baja", "La alternativa no tiene análisis técnico.", "Describir qué se hace, con qué especificaciones y con qué norma técnica."));
  }
  if (!prep.factoresLocalizacion?.length) {
    resultado.push(obs("sin_factores_localizacion", "baja", "No dice qué factores pesaron en la localización.", "Elegir los factores de la lista de la MGA."));
  }
  const sinCoordenadas = sitios.filter((s) => s.coordenadas === null);
  if (sinCoordenadas.length > 0) {
    resultado.push(obs("sitio_sin_coordenadas", "baja", `Faltan las coordenadas de ${nombrar(sinCoordenadas.map((s) => s.nombre))}.`, "Buscar en el expediente latitud, longitud o paralelos y pasarlas a grados decimales, con la longitud negativa. Si solo están las del municipio, sirven, y se dice.", sinCoordenadas[0].id));
  }
  return resultado;
}
