import type { ModeloMga, NodoArbolMga } from "@/db/schema/modelos-mga";

/**
 * Los ids que el modelo usa en sus relaciones apuntan a elementos que existen
 * en el mismo modelo. Corre antes de cada guardado: un cambio que deja un id
 * colgando no se guarda. Devuelve un problema por línea, vacío si no hay.
 *
 * No juzga la coherencia (una causa sin objetivo, un objetivo sin producto):
 * eso es de las comprobaciones de la fase 2. Aquí solo importa que ninguna
 * relación apunte a la nada.
 */
export function revisarReferencias(modelo: ModeloMga): string[] {
  const problemas: string[] = [];
  const { identificacion, sitios, preparacion } = modelo;

  const vistos = new Set<string>();
  const ids = [
    ...identificacion.alineacion.map((a) => a.id),
    ...identificacion.causas.map((c) => c.id),
    ...identificacion.efectos.map((e) => e.id),
    ...identificacion.participantes.map((p) => p.id),
    ...identificacion.poblacion.caracteristicas.map((c) => c.id),
    ...identificacion.objetivosEspecificos.map((o) => o.id),
    ...sitios.map((s) => s.id),
    ...preparacion.productos.flatMap((p) => [p.id, ...p.indicadores.map((i) => i.id), ...p.actividades.map((a) => a.id)]),
    ...preparacion.necesidades.map((n) => n.id),
    ...preparacion.alternativas.map((a) => a.id),
    ...preparacion.riesgos.map((r) => r.id),
    ...preparacion.beneficios.map((b) => b.id),
    ...modelo.programacion.fuentes.map((f) => f.id),
    ...modelo.programacion.focalizacion.map((f) => f.id),
    ...(identificacion.indicadoresObjetivo ?? []).map((i) => i.id),
    ...(modelo.programacion.indicadoresGestion ?? []).map((i) => i.id),
  ];
  for (const id of ids) {
    if (vistos.has(id)) problemas.push(`El id ${id} está repetido.`);
    vistos.add(id);
  }

  problemas.push(...revisarArbol(identificacion.causas, "causa"), ...revisarArbol(identificacion.efectos, "efecto"));

  const causas = new Set(identificacion.causas.map((c) => c.id));
  for (const objetivo of identificacion.objetivosEspecificos) {
    for (const causaId of objetivo.causaIds) {
      if (!causas.has(causaId)) problemas.push(`El objetivo "${objetivo.texto}" atiende una causa que no existe (${causaId}).`);
    }
  }

  const objetivos = new Set(identificacion.objetivosEspecificos.map((o) => o.id));
  const idsSitios = new Set(sitios.map((s) => s.id));
  for (const producto of preparacion.productos) {
    if (producto.objetivoId !== null && !objetivos.has(producto.objetivoId)) {
      problemas.push(`El producto "${producto.nombre}" atiende un objetivo que no existe (${producto.objetivoId}).`);
    }
    for (const sitioId of producto.sitioIds) {
      if (!idsSitios.has(sitioId)) problemas.push(`El producto "${producto.nombre}" va a un sitio que no existe (${sitioId}).`);
    }
  }

  const productos = new Set(preparacion.productos.map((p) => p.id));
  const actividades = new Set(preparacion.productos.flatMap((p) => p.actividades.map((a) => a.id)));
  for (const r of preparacion.riesgos) {
    const valido = r.nivel === "proposito" ? r.refId === null : r.refId !== null && (r.nivel === "componente" ? productos : actividades).has(r.refId);
    if (!valido) problemas.push(`El riesgo "${r.descripcion}" apunta a ${r.refId ? `un elemento que no es de su nivel o no existe (${r.refId})` : "nada y no es del objetivo general"}.`);
  }
  if (preparacion.alternativas.filter((a) => a.seleccionada).length > 1) problemas.push("Hay más de una alternativa seleccionada.");
  for (const serie of [...preparacion.necesidades.map((n) => ({ nombre: n.bien, anios: n.serie.map((s) => s.anio) })), ...preparacion.beneficios.map((b) => ({ nombre: b.descripcion, anios: b.serie.map((s) => s.anio) }))]) {
    if (new Set(serie.anios).size !== serie.anios.length) problemas.push(`La serie de "${serie.nombre}" repite un año.`);
  }

  const indicadores = new Set(preparacion.productos.flatMap((p) => p.indicadores.map((i) => i.id)));
  const metas = new Set<string>();
  for (const m of modelo.programacion.metasPorVigencia) {
    if (!indicadores.has(m.indicadorId)) problemas.push(`Hay una meta por vigencia de un indicador que no existe (${m.indicadorId}).`);
    const clave = `${m.indicadorId}:${m.vigencia}`;
    if (metas.has(clave)) problemas.push(`El indicador ${m.indicadorId} tiene dos metas en ${m.vigencia}.`);
    metas.add(clave);
  }
  return problemas;
}

/** Una causa o un efecto indirecto apunta a uno directo del mismo árbol: dos niveles, como en la MGA. */
function revisarArbol(nodos: NodoArbolMga[], nombre: "causa" | "efecto"): string[] {
  const porId = new Map(nodos.map((n) => [n.id, n]));
  return nodos.flatMap((nodo) => {
    if (nodo.padreId === null) return [];
    const padre = porId.get(nodo.padreId);
    if (!padre) return [`La ${nombre} "${nodo.texto}" cuelga de una ${nombre} que no existe (${nodo.padreId}).`];
    if (padre.padreId !== null) return [nombre === "causa" ? `La causa "${nodo.texto}" cuelga de otra indirecta: solo puede colgar de una directa.` : `El ${nombre} "${nodo.texto}" cuelga de otro indirecto: solo puede colgar de uno directo.`];
    return [];
  });
}
