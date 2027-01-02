import type { LineaInversion } from "@/db/schema";
import { randomUUID } from "node:crypto";
import type { PerfilIdea } from "@/db/schema/ideaciones";
import type { ArbolDocumento } from "@/db/schema/formulaciones";
import type {
  Dato,
  FuentesModeloMga,
  InstrumentoAlineacion,
  ModeloMga,
  NodoArbolMga,
  ProductoMga,
  SitioMga,
} from "@/db/schema/modelos-mga";
import type { Cronograma, Presupuesto } from "@/db/schema/presupuestos";
import { borrarCitas } from "@/lib/citas-fuente";
import { DOCUMENTO_ALCANCE } from "@/lib/documento-alcance";
import { huellaAlcance, ponerMetasDelAlcance, type AlcanceModelo } from "./alcance-modelo";

/** Lo que ya existe del proyecto y de donde sale el modelo cuando nadie lo ha armado. */
export type FuentesArmado = {
  proyecto: { municipios: string[]; lineaInversion?: LineaInversion | null };
  /** La última idea aprobada, y desde cuándo existe. */
  idea: { id: string; perfil: PerfilIdea; creadaEn?: Date } | null;
  /** La última formulación con documento: de ella salen los árboles. */
  formulacion: { id: string; arbolProblemas: ArbolDocumento | null; arbolObjetivos: ArbolDocumento | null } | null;
  presupuesto: { version: number; presupuesto: Presupuesto | null; cronograma: Cronograma | null } | null;
  /** Las sedes que confirmó el equipo, para las metas que las cuentan. */
  alcance?: AlcanceModelo | null;
};

/** Con qué fuentes queda armado el modelo, para saber después si alguna cambió. */
export function fuentesDe(fuentes: FuentesArmado): FuentesModeloMga {
  return {
    ideacionId: fuentes.idea?.id ?? null,
    formulacionId: fuentes.formulacion?.id ?? null,
    presupuestoVersion: fuentes.presupuesto?.presupuesto ? fuentes.presupuesto.version : null,
    alcance: huellaAlcance(fuentes.alcance),
  };
}

/** Si alguna fuente cambió desde el último armado: hay una idea, una formulación o un presupuesto más nuevos, o el alcance cuenta otra cosa. */
export function fuentesCambiaron(guardadas: FuentesModeloMga, actuales: FuentesModeloMga): boolean {
  return (
    guardadas.ideacionId !== actuales.ideacionId ||
    guardadas.formulacionId !== actuales.formulacionId ||
    guardadas.presupuestoVersion !== actuales.presupuestoVersion ||
    (guardadas.alcance ?? null) !== (actuales.alcance ?? null)
  );
}

/** Si hay de donde armar el modelo: al menos la idea aprobada, la formulación o el presupuesto. */
export function hayFuentes(fuentes: FuentesArmado): boolean {
  return fuentes.idea !== null || fuentes.formulacion !== null || Boolean(fuentes.presupuesto?.presupuesto);
}

/**
 * Quita las referencias a fuentes que trae el perfil de la idea ("[1]",
 * "[1, 3]", "[1, p. 74]"): apuntan a la lista de fuentes del perfil y en el modelo no
 * llevan a ningún lado.
 */
export function sinCitas(texto: string): string {
  return borrarCitas(texto)
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

function perfilSinCitas(perfil: PerfilIdea): PerfilIdea {
  return {
    ...perfil,
    problema: sinCitas(perfil.problema),
    causas: perfil.causas.map(sinCitas),
    efectos: perfil.efectos.map(sinCitas),
    poblacion: { ...perfil.poblacion, descripcion: sinCitas(perfil.poblacion.descripcion) },
    objetivoGeneral: sinCitas(perfil.objetivoGeneral),
    objetivosEspecificos: perfil.objetivosEspecificos.map(sinCitas),
    alternativa: { descripcion: sinCitas(perfil.alternativa.descripcion), productos: perfil.alternativa.productos.map(sinCitas) },
    alineacion: perfil.alineacion.map((a) => ({ instrumento: sinCitas(a.instrumento), como: sinCitas(a.como) })),
  };
}

export function arbolSinCitas(arbol: ArbolDocumento | null): ArbolDocumento | null {
  if (!arbol) return null;
  const ramas = (rs: ArbolDocumento["causas"]) => rs.map((r) => ({ ...r, texto: sinCitas(r.texto), hijos: r.hijos.map(sinCitas) }));
  return { centro: sinCitas(arbol.centro), causas: ramas(arbol.causas), efectos: ramas(arbol.efectos) };
}

/** Clave de un texto para reconocerlo entre armados: sin tildes, mayúsculas ni referencias a fuentes. */
const normalizar = (texto: string) =>
  sinCitas(texto)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Arma el modelo con lo que ya existe del proyecto:
 *
 * - Problema, causas y efectos: del árbol de problemas de la última formulación
 *   o, sin ella, de la idea aprobada (todas directas).
 * - Objetivos: del árbol de objetivos o de la idea. Cada objetivo atiende la
 *   causa directa de su misma posición cuando hay tantos objetivos como causas
 *   directas, como en la MGA, donde cada medio sale de una causa.
 * - Sitios: uno por municipio del proyecto, sin beneficiarios.
 * - Productos: uno por componente del presupuesto (en la plantilla un
 *   componente es un producto) con sus actividades del cronograma o, sin
 *   presupuesto, los productos de la idea. Se atan al objetivo de su misma
 *   posición cuando hay tantos productos como objetivos.
 * - Metas: las que cuentan sedes o unidades del alcance confirmado
 *   (`ponerMetasDelAlcance`).
 * - Alternativas: la de la idea, como la seleccionada. Necesidades, riesgos,
 *   operación, beneficios, evaluación y programación no salen de ninguna
 *   fuente: empiezan vacíos.
 *
 * Lo que no se puede deducir queda vacío o sin vincular para que lo marquen
 * las comprobaciones. Con un modelo anterior, los elementos que siguen
 * conservan su id y lo editado que sigue teniendo sentido (ver `conservarEdiciones`).
 */
export function armarModelo(
  fuentes: FuentesArmado,
  anterior: ModeloMga | null,
  ahora: Date,
  nuevoId: () => string = randomUUID,
): ModeloMga {
  const ids = idsAnteriores(anterior);
  const usados = new Set<string>();
  const id = (coleccion: string, clave: string) => {
    const llave = `${coleccion}:${normalizar(clave)}`;
    const previo = ids.get(llave);
    if (previo && !usados.has(previo)) {
      usados.add(previo);
      return previo;
    }
    const nuevo = nuevoId();
    usados.add(nuevo);
    return nuevo;
  };
  const en = ahora.toISOString();
  const dato = <T>(valor: T | null, nota: string | null = null): Dato<T> => ({
    valor,
    respaldo: { tipo: "sin_respaldo", nota },
    actualizadoPor: null,
    actualizadoEn: en,
  });

  const perfil = fuentes.idea ? perfilSinCitas(fuentes.idea.perfil) : null;
  const arbolProblemas = arbolSinCitas(fuentes.formulacion?.arbolProblemas ?? null);
  const arbolObjetivos = arbolSinCitas(fuentes.formulacion?.arbolObjetivos ?? null);

  const causas = arbolProblemas
    ? nodosDeRamas(arbolProblemas.causas, (texto) => id("causa", texto))
    : (perfil?.causas ?? []).map((texto) => ({ id: id("causa", texto), texto, padreId: null }));
  const efectos = arbolProblemas
    ? nodosDeRamas(arbolProblemas.efectos, (texto) => id("efecto", texto))
    : (perfil?.efectos ?? []).map((texto) => ({ id: id("efecto", texto), texto, padreId: null }));

  const causasDirectas = causas.filter((c) => c.padreId === null);
  const textosObjetivos = arbolObjetivos ? arbolObjetivos.causas.map((r) => r.texto) : (perfil?.objetivosEspecificos ?? []);
  const objetivosEspecificos = textosObjetivos.map((texto, i) => ({
    id: id("objetivo", texto),
    texto,
    causaIds: textosObjetivos.length === causasDirectas.length ? [causasDirectas[i].id] : [],
  }));

  const sitios: SitioMga[] = fuentes.proyecto.municipios.map((municipio) => ({
    id: id("sitio", municipio),
    nombre: municipio,
    codigoOficial: null,
    municipio,
    coordenadas: null,
    beneficiarios: dato<number>(null),
  }));

  const productos = armarProductos(fuentes, perfil, (coleccion, clave) => id(coleccion, clave)).map((p, i, todos) => ({
    ...p,
    objetivoId: todos.length === objetivosEspecificos.length ? objetivosEspecificos[i].id : null,
    sitioIds: sitios.length === 1 ? [sitios[0].id] : [],
  }));

  const modelo: ModeloMga = {
    identificacion: {
      alineacion: (perfil?.alineacion ?? []).map((a) => {
        const programa = [a.instrumento, a.como].map((t) => t.trim()).filter(Boolean).join(". ");
        return { id: id("alineacion", programa), instrumento: instrumentoDe(a.instrumento), programa, meta: null };
      }),
      problema: {
        enunciado: arbolProblemas?.centro ?? perfil?.problema ?? "",
        magnitud: dato<{ cantidad: number; unidad: string; anio: number }>(null),
      },
      causas,
      efectos,
      participantes: [],
      poblacion: {
        descripcion: perfil?.poblacion.descripcion ?? "",
        afectada: dato<number>(null),
        objetivo: dato(perfil?.poblacion.cantidad ?? null, perfil?.poblacion.fuente ?? null),
        caracteristicas: [],
      },
      objetivoGeneral: arbolObjetivos?.centro ?? perfil?.objetivoGeneral ?? "",
      objetivosEspecificos,
    },
    sitios,
    preparacion: {
      productos,
      necesidades: [],
      alternativas:
        perfil && perfil.alternativa.descripcion.trim()
          ? [
              {
                id: id("alternativa", perfil.nombre || "alternativa de la idea"),
                nombre: perfil.nombre.trim() || "Alternativa propuesta",
                descripcion: perfil.alternativa.descripcion.trim(),
                seleccionada: true,
                costoInversion: dato<number>(null),
                motivo: "",
              },
            ]
          : [],
      riesgos: [],
      operacion: null,
      beneficios: [],
    },
    evaluacion: { metodo: null, anioInicio: null, horizonteAnios: null, parametros: null },
    programacion: { metasPorVigencia: [], fuentes: [], focalizacion: [] },
  };
  const conservado = anterior ? conservarEdiciones(modelo, anterior, fuentes) : modelo;
  return ponerMetasDelAlcance(conservado, fuentes.alcance, fuentes.presupuesto?.presupuesto ?? null, en);
}

/** Ramas del árbol a nodos: la rama es directa y sus hijos cuelgan de ella. */
function nodosDeRamas(ramas: ArbolDocumento["causas"], id: (texto: string) => string): NodoArbolMga[] {
  return ramas.flatMap((rama) => {
    const directa = { id: id(rama.texto), texto: rama.texto, padreId: null };
    return [directa, ...rama.hijos.map((texto) => ({ id: id(texto), texto, padreId: directa.id }))];
  });
}

function armarProductos(
  fuentes: FuentesArmado,
  perfil: PerfilIdea | null,
  id: (coleccion: string, clave: string) => string,
): Omit<ProductoMga, "objetivoId" | "sitioIds">[] {
  const componentes = fuentes.presupuesto?.presupuesto?.componentes ?? [];
  const cronograma = fuentes.presupuesto?.cronograma?.actividades ?? [];
  if (componentes.length > 0) {
    return componentes.map((c) => ({
      id: id("producto", `componente ${c.id}`),
      codigoDnp: null,
      nombre: c.nombre,
      unidad: null,
      componenteId: c.id,
      indicadores: [],
      actividades: cronograma
        .filter((a) => a.componenteId === c.id)
        .map((a) => ({ id: id("actividad", `cronograma ${a.id}`), nombre: a.nombre, etapa: "inversion" as const, cronogramaId: a.id })),
    }));
  }
  return (perfil?.alternativa.productos ?? []).map((nombre) => ({
    id: id("producto", nombre),
    codigoDnp: null,
    nombre,
    unidad: null,
    componenteId: null,
    indicadores: [],
    actividades: [],
  }));
}

/** El instrumento de planeación por las palabras con que lo nombró Hugo en la idea. */
export function instrumentoDe(texto: string): InstrumentoAlineacion {
  const t = normalizar(texto);
  if (/reconstruccion|emergencia|desastre/.test(t)) return "reconstruccion";
  if (/\bpnd\b|nacional/.test(t)) return "pnd";
  if (/departament|gobernacion/.test(t)) return "departamental";
  if (/municip|alcaldia/.test(t)) return "municipal";
  return "sectorial";
}

/**
 * Llaves con que se reconoce un elemento del modelo anterior para conservar su
 * id: el texto de causas, efectos y objetivos, el municipio del sitio, el
 * componente o el nombre del producto y la actividad del cronograma.
 */
function idsAnteriores(anterior: ModeloMga | null): Map<string, string> {
  const ids = new Map<string, string>();
  if (!anterior) return ids;
  const poner = (coleccion: string, clave: string, id: string) => {
    const llave = `${coleccion}:${normalizar(clave)}`;
    if (!ids.has(llave)) ids.set(llave, id);
  };
  const { identificacion, sitios, preparacion } = anterior;
  for (const c of identificacion.causas) poner("causa", c.texto, c.id);
  for (const e of identificacion.efectos) poner("efecto", e.texto, e.id);
  for (const o of identificacion.objetivosEspecificos) poner("objetivo", o.texto, o.id);
  for (const a of identificacion.alineacion) poner("alineacion", a.programa, a.id);
  for (const s of sitios) poner("sitio", s.municipio, s.id);
  for (const p of preparacion.productos) {
    poner("producto", p.componenteId ? `componente ${p.componenteId}` : p.nombre, p.id);
    for (const a of p.actividades) poner("actividad", a.cronogramaId ? `cronograma ${a.cronogramaId}` : a.nombre, a.id);
  }
  return ids;
}

/** Un dato con fuente o confirmado por una persona vale más que lo que deduce el armado. */
const fijado = (d: Dato<unknown>) => d.respaldo.tipo !== "sin_respaldo";

/**
 * La población que citó Hugo de un documento cede si una idea posterior la
 * contó con el alcance confirmado: la del documento cuenta las sedes de antes.
 * La que confirmó o escribió una persona se respeta, y la que se citó después
 * de la idea también.
 */
const contadaConElAlcance = (previa: Dato<number>, nueva: Dato<number>, idea: FuentesArmado["idea"]) =>
  previa.respaldo.tipo === "con_fuente" &&
  previa.actualizadoPor === null &&
  nueva.valor !== null &&
  nueva.respaldo.tipo === "sin_respaldo" &&
  (nueva.respaldo.nota ?? "").includes(DOCUMENTO_ALCANCE) &&
  idea?.creadaEn !== undefined &&
  new Date(previa.actualizadoEn) < idea.creadaEn;

/**
 * Lo que el equipo o Hugo editaron en el modelo anterior y sigue teniendo
 * sentido con las fuentes nuevas:
 *
 * - Las cifras con fuente o confirmadas, salvo la población que una idea posterior
 *   contó con el alcance (`contadaConElAlcance`).
 * - Los sitios cuyo municipio sigue en el proyecto (los municipios sin sitio
 *   ganan uno). Sin municipios en la ficha, todos los anteriores.
 * - De cada objetivo que sigue, las causas que atiende, si alguna sigue.
 * - De cada producto que sigue, su objetivo, código, unidad, sitios,
 *   indicadores, si es el principal, los ítems del presupuesto de cada
 *   actividad y las actividades que no salen del cronograma.
 * - De cada alineación que sigue, el instrumento y la meta.
 * - Las necesidades, las alternativas, la operación y los beneficios, que no
 *   salen de ninguna fuente sino del equipo y de Hugo. Si había alternativas,
 *   la de la idea no se agrega otra vez.
 * - Los riesgos cuyo producto o actividad sigue.
 * - Los participantes, las características de la población, los indicadores del
 *   objetivo general y de gestión, el análisis técnico y los factores de
 *   localización, que tampoco salen de ninguna fuente.
 * - La evaluación, las fuentes de financiación, la focalización y las metas
 *   por vigencia de los indicadores que siguen.
 *
 * Lo que se agregó a mano y no sale de ninguna fuente (una causa nueva, un
 * producto sin componente que la idea no nombra) no sigue: el panel lo avisa
 * antes de volver a armar.
 */
function conservarEdiciones(modelo: ModeloMga, anterior: ModeloMga, { proyecto: { municipios }, idea }: Pick<FuentesArmado, "proyecto" | "idea">): ModeloMga {
  const previa = anterior.identificacion;
  const ident = modelo.identificacion;

  const enProyecto = new Set(municipios);
  const sitiosConservados = municipios.length === 0 ? anterior.sitios : anterior.sitios.filter((s) => enProyecto.has(s.municipio));
  const cubiertos = new Set(sitiosConservados.map((s) => s.municipio));
  const sitios = [...sitiosConservados, ...modelo.sitios.filter((s) => !cubiertos.has(s.municipio) && !sitiosConservados.some((c) => c.id === s.id))];
  const idsSitios = new Set(sitios.map((s) => s.id));

  const causas = new Set(ident.causas.map((c) => c.id));
  const objetivosPrevios = new Map(previa.objetivosEspecificos.map((o) => [o.id, o]));
  const objetivosEspecificos = ident.objetivosEspecificos.map((o) => {
    const atendidas = (objetivosPrevios.get(o.id)?.causaIds ?? []).filter((c) => causas.has(c));
    return atendidas.length > 0 ? { ...o, causaIds: atendidas } : o;
  });
  const objetivos = new Set(objetivosEspecificos.map((o) => o.id));

  const productosPrevios = new Map(anterior.preparacion.productos.map((p) => [p.id, p]));
  const productos = modelo.preparacion.productos.map((p) => {
    const previo = productosPrevios.get(p.id);
    if (!previo) return { ...p, sitioIds: p.sitioIds.filter((s) => idsSitios.has(s)) };
    const deCronograma = new Set(p.actividades.map((a) => a.id));
    const itemsPrevios = new Map(previo.actividades.map((a) => [a.id, a.partidaIds]));
    const sitioIds = previo.sitioIds.filter((s) => idsSitios.has(s));
    return {
      ...p,
      objetivoId: previo.objetivoId && objetivos.has(previo.objetivoId) ? previo.objetivoId : p.objetivoId,
      codigoDnp: previo.codigoDnp ?? p.codigoDnp,
      unidad: previo.unidad ?? p.unidad,
      sitioIds: sitioIds.length > 0 ? sitioIds : p.sitioIds.filter((s) => idsSitios.has(s)),
      ...(previo.principal ? { principal: true } : {}),
      indicadores: previo.indicadores.length > 0 ? previo.indicadores : p.indicadores,
      actividades: [...p.actividades.map((a) => ({ ...a, ...(itemsPrevios.get(a.id) ? { partidaIds: itemsPrevios.get(a.id) } : {}) })), ...previo.actividades.filter((a) => a.cronogramaId === null && !deCronograma.has(a.id))],
    };
  });

  const previaPrep = anterior.preparacion;
  const siguen = new Set([...productos.map((p) => p.id), ...productos.flatMap((p) => p.actividades.map((a) => a.id))]);
  const riesgos = previaPrep.riesgos.filter((r) => r.refId === null || siguen.has(r.refId));

  const indicadores = new Set(productos.flatMap((p) => p.indicadores.map((i) => i.id)));

  const alineacionPrevia = new Map(previa.alineacion.map((a) => [a.id, a]));
  return {
    ...modelo,
    identificacion: {
      ...ident,
      alineacion: ident.alineacion.map((a) => {
        const previo = alineacionPrevia.get(a.id);
        return previo ? { ...a, instrumento: previo.instrumento, meta: previo.meta } : a;
      }),
      problema: { ...ident.problema, magnitud: fijado(previa.problema.magnitud) ? previa.problema.magnitud : ident.problema.magnitud },
      poblacion: {
        ...ident.poblacion,
        afectada: fijado(previa.poblacion.afectada) ? previa.poblacion.afectada : ident.poblacion.afectada,
        objetivo: fijado(previa.poblacion.objetivo) && !contadaConElAlcance(previa.poblacion.objetivo, ident.poblacion.objetivo, idea) ? previa.poblacion.objetivo : ident.poblacion.objetivo,
        caracteristicas: previa.poblacion.caracteristicas,
      },
      participantes: previa.participantes,
      ...(previa.indicadoresObjetivo ? { indicadoresObjetivo: previa.indicadoresObjetivo } : {}),
      objetivosEspecificos,
    },
    sitios,
    ...(anterior.soporteTerritorio ? { soporteTerritorio: anterior.soporteTerritorio } : {}),
    preparacion: {
      ...modelo.preparacion,
      productos,
      necesidades: previaPrep.necesidades,
      alternativas: previaPrep.alternativas.length > 0 ? previaPrep.alternativas : modelo.preparacion.alternativas,
      riesgos,
      operacion: previaPrep.operacion,
      beneficios: previaPrep.beneficios,
      ...(previaPrep.analisisTecnico !== undefined ? { analisisTecnico: previaPrep.analisisTecnico } : {}),
      ...(previaPrep.factoresLocalizacion ? { factoresLocalizacion: previaPrep.factoresLocalizacion } : {}),
    },
    evaluacion: anterior.evaluacion,
    programacion: {
      ...anterior.programacion,
      metasPorVigencia: anterior.programacion.metasPorVigencia.filter((m) => indicadores.has(m.indicadorId)),
    },
  };
}
