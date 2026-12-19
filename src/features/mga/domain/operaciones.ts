import type {
  ActividadMga,
  Dato,
  IndicadorMga,
  InstrumentoAlineacion,
  ModeloMga,
  NodoArbolMga,
  ProductoMga,
  Respaldo,
} from "@/db/schema/modelos-mga";
import { revisarReferencias } from "./referencias";

/**
 * Los cambios que se le hacen al modelo a mano o desde un hilo: Hugo y el
 * panel usan las mismas operaciones, se aplican en orden sobre una copia y el
 * resultado pasa por `revisarReferencias` (y por el esquema, en `operarModelo`)
 * antes de quedar.
 * Si una falla no cambia nada. Los ids de lo nuevo los pone el código.
 */

/** Una cifra del modelo, por dónde está. */
export type RutaDato =
  | { dato: "magnitud" }
  | { dato: "poblacion_afectada" }
  | { dato: "poblacion_objetivo" }
  | { dato: "beneficiarios"; id: string }
  | { dato: "meta"; id: string };

export type ValorMagnitud = { cantidad: number; unidad: string; anio: number };

type Etapa = ActividadMga["etapa"];

export type OperacionModelo =
  | { op: "texto"; campo: "problema" | "objetivoGeneral" | "poblacion"; texto: string }
  | { op: "agregarNodo"; arbol: "causas" | "efectos"; texto: string; padreId: string | null }
  | { op: "cambiarNodo"; id: string; texto?: string; padreId?: string | null }
  | { op: "agregarObjetivo"; texto: string; causaIds: string[] }
  | { op: "cambiarObjetivo"; id: string; texto?: string; causaIds?: string[] }
  | { op: "agregarSitio"; nombre: string; municipio: string; codigoOficial: string | null }
  | { op: "cambiarSitio"; id: string; nombre?: string; municipio?: string; codigoOficial?: string | null }
  | {
      op: "agregarProducto";
      nombre: string;
      objetivoId: string | null;
      codigoDnp: string | null;
      unidad: string | null;
      sitioIds: string[];
      componenteId: string | null;
    }
  | {
      op: "cambiarProducto";
      id: string;
      nombre?: string;
      objetivoId?: string | null;
      codigoDnp?: string | null;
      unidad?: string | null;
      sitioIds?: string[];
      componenteId?: string | null;
    }
  | { op: "agregarIndicador"; productoId: string; nombre: string; codigoDnp: string | null; unidad: string | null }
  | { op: "cambiarIndicador"; id: string; nombre?: string; codigoDnp?: string | null; unidad?: string | null }
  | { op: "agregarActividad"; productoId: string; nombre: string; etapa: Etapa }
  | { op: "cambiarActividad"; id: string; nombre?: string; etapa?: Etapa; productoId?: string }
  | { op: "agregarAlineacion"; instrumento: InstrumentoAlineacion; programa: string; meta: string | null }
  | { op: "cambiarAlineacion"; id: string; instrumento?: InstrumentoAlineacion; programa?: string; meta?: string | null }
  | { op: "quitar"; id: string }
  | { op: "fijarDato"; ruta: RutaDato; valor: number | ValorMagnitud | null; respaldo: Respaldo };

/** Quién hace el cambio y cuándo. `autor` null: Hugo o el armado. */
export type AutoriaCambio = { autor: string | null; ahora: Date; nuevoId: () => string };

export type ResultadoOperaciones =
  | {
      modelo: ModeloMga;
      /** Lo que cambió, en una frase por operación, para el hilo y el historial. */
      cambios: string[];
      /** Los ids de lo que se agregó, en el orden de las operaciones que agregan. */
      nuevos: string[];
    }
  | { error: string };

const corto = (texto: string) => (texto.length > 70 ? `${texto.slice(0, 67)}...` : texto);
const comillas = (texto: string) => `«${corto(texto)}»`;
const limpio = (texto: string) => texto.replace(/\s+/g, " ").trim();
const opcional = (texto: string | null | undefined) => (texto === undefined ? undefined : texto === null ? null : limpio(texto) || null);

/** Lo que se puede encontrar por id en el modelo, con dónde está. */
type Elemento =
  | { tipo: "causa" | "efecto"; nodo: NodoArbolMga }
  | { tipo: "objetivo"; objetivo: ModeloMga["identificacion"]["objetivosEspecificos"][number] }
  | { tipo: "sitio"; sitio: ModeloMga["sitios"][number] }
  | { tipo: "producto"; producto: ProductoMga }
  | { tipo: "indicador"; indicador: IndicadorMga; producto: ProductoMga }
  | { tipo: "actividad"; actividad: ActividadMga; producto: ProductoMga }
  | { tipo: "alineacion"; alineacion: ModeloMga["identificacion"]["alineacion"][number] };

function buscar(modelo: ModeloMga, id: string): Elemento | null {
  const { identificacion: ident, sitios, preparacion } = modelo;
  const causa = ident.causas.find((c) => c.id === id);
  if (causa) return { tipo: "causa", nodo: causa };
  const efecto = ident.efectos.find((e) => e.id === id);
  if (efecto) return { tipo: "efecto", nodo: efecto };
  const objetivo = ident.objetivosEspecificos.find((o) => o.id === id);
  if (objetivo) return { tipo: "objetivo", objetivo };
  const sitio = sitios.find((s) => s.id === id);
  if (sitio) return { tipo: "sitio", sitio };
  const alineacion = ident.alineacion.find((a) => a.id === id);
  if (alineacion) return { tipo: "alineacion", alineacion };
  for (const producto of preparacion.productos) {
    if (producto.id === id) return { tipo: "producto", producto };
    const indicador = producto.indicadores.find((i) => i.id === id);
    if (indicador) return { tipo: "indicador", indicador, producto };
    const actividad = producto.actividades.find((a) => a.id === id);
    if (actividad) return { tipo: "actividad", actividad, producto };
  }
  return null;
}

const NOMBRE_ELEMENTO: Record<Elemento["tipo"], string> = {
  causa: "la causa",
  efecto: "el efecto",
  objetivo: "el objetivo",
  sitio: "el sitio",
  producto: "el producto",
  indicador: "el indicador",
  actividad: "la actividad",
  alineacion: "la alineación",
};

function textoDe(e: Elemento): string {
  switch (e.tipo) {
    case "causa":
    case "efecto":
      return e.nodo.texto;
    case "objetivo":
      return e.objetivo.texto;
    case "sitio":
      return e.sitio.nombre;
    case "producto":
      return e.producto.nombre;
    case "indicador":
      return e.indicador.nombre;
    case "actividad":
      return e.actividad.nombre;
    case "alineacion":
      return e.alineacion.programa;
  }
}

/** Cómo se nombra una cifra del modelo para el equipo. Null si la ruta no lleva a nada. */
export function nombreDato(modelo: ModeloMga, ruta: RutaDato): string | null {
  switch (ruta.dato) {
    case "magnitud":
      return "la magnitud del problema";
    case "poblacion_afectada":
      return "la población afectada";
    case "poblacion_objetivo":
      return "la población objetivo";
    case "beneficiarios": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "sitio" ? `los beneficiarios de ${e.sitio.nombre}` : null;
    }
    case "meta": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "indicador" ? `la meta de ${comillas(e.indicador.nombre)}` : null;
    }
  }
}

/** La cifra del modelo en esa ruta, o null si la ruta no lleva a nada. */
export function datoEn(modelo: ModeloMga, ruta: RutaDato): Dato<number> | Dato<ValorMagnitud> | null {
  switch (ruta.dato) {
    case "magnitud":
      return modelo.identificacion.problema.magnitud;
    case "poblacion_afectada":
      return modelo.identificacion.poblacion.afectada;
    case "poblacion_objetivo":
      return modelo.identificacion.poblacion.objetivo;
    case "beneficiarios": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "sitio" ? e.sitio.beneficiarios : null;
    }
    case "meta": {
      const e = buscar(modelo, ruta.id);
      return e?.tipo === "indicador" ? e.indicador.meta : null;
    }
  }
}

/** Todas las cifras del modelo con su ruta y su nombre, en el orden del panel. */
export function datosDelModelo(modelo: ModeloMga): { ruta: RutaDato; nombre: string; dato: Dato<number> | Dato<ValorMagnitud> }[] {
  const rutas: RutaDato[] = [
    { dato: "magnitud" },
    { dato: "poblacion_afectada" },
    { dato: "poblacion_objetivo" },
    ...modelo.sitios.map((s): RutaDato => ({ dato: "beneficiarios", id: s.id })),
    ...modelo.preparacion.productos.flatMap((p) => p.indicadores.map((i): RutaDato => ({ dato: "meta", id: i.id }))),
  ];
  return rutas.map((ruta) => ({ ruta, nombre: nombreDato(modelo, ruta)!, dato: datoEn(modelo, ruta)! }));
}

/** El valor de una cifra dicho para el equipo. */
export function valorTexto(valor: number | ValorMagnitud | null): string {
  if (valor === null) return "vacío";
  if (typeof valor === "number") return valor.toLocaleString("es-CO");
  return `${valor.cantidad.toLocaleString("es-CO")} ${valor.unidad} en ${valor.anio}`;
}

const RESPALDO_TEXTO: Record<Respaldo["tipo"], string> = {
  con_fuente: "con fuente",
  confirmado: "confirmado",
  sin_respaldo: "sin respaldo",
};

/**
 * Aplica las operaciones en orden sobre una copia del modelo. Devuelve el
 * modelo nuevo con lo que cambió, o el error de la primera que no se pudo
 * aplicar o de la validación final: entonces no cambia nada.
 */
export function aplicarOperacionesModelo(original: ModeloMga, operaciones: readonly OperacionModelo[], autoria: AutoriaCambio): ResultadoOperaciones {
  const modelo = structuredClone(original);
  const cambios: string[] = [];
  const nuevos: string[] = [];
  const en = autoria.ahora.toISOString();

  for (const [n, op] of operaciones.entries()) {
    const resultado = aplicar(modelo, op, autoria, en);
    if ("error" in resultado) return { error: operaciones.length > 1 ? `Operación ${n + 1}: ${resultado.error} No se cambió nada.` : resultado.error };
    cambios.push(resultado.cambio);
    if (resultado.nuevo) nuevos.push(resultado.nuevo);
  }

  const problemas = revisarReferencias(modelo);
  if (problemas.length > 0) return { error: `${problemas.join(" ")} No se cambió nada.` };
  return { modelo, cambios, nuevos };
}

type Paso = { cambio: string; nuevo?: string } | { error: string };

function aplicar(modelo: ModeloMga, op: OperacionModelo, { autor, nuevoId }: AutoriaCambio, en: string): Paso {
  const ident = modelo.identificacion;
  const noEsta = (id: string, que: string) => ({ error: `No hay ${que} con el id ${id}. Usa los ids del modelo tal como vienen.` });
  const vacio = (que: string) => ({ error: `${que} no puede quedar vacío.` });

  switch (op.op) {
    case "texto": {
      const texto = limpio(op.texto);
      if (op.campo === "problema") {
        if (!texto) return vacio("El problema central");
        ident.problema.enunciado = texto;
        return { cambio: `cambió el problema central a ${comillas(texto)}` };
      }
      if (op.campo === "objetivoGeneral") {
        if (!texto) return vacio("El objetivo general");
        ident.objetivoGeneral = texto;
        return { cambio: `cambió el objetivo general a ${comillas(texto)}` };
      }
      ident.poblacion.descripcion = texto;
      return { cambio: "cambió la descripción de la población" };
    }

    case "agregarNodo": {
      const texto = limpio(op.texto);
      if (!texto) return vacio("El texto");
      const nodos = ident[op.arbol];
      if (op.padreId !== null && !nodos.some((n) => n.id === op.padreId && n.padreId === null)) {
        return { error: `${op.arbol === "causas" ? "La causa" : "El efecto"} indirecto cuelga de uno directo: ${op.padreId} no es uno directo del mismo árbol.` };
      }
      const id = nuevoId();
      nodos.push({ id, texto, padreId: op.padreId });
      const que = op.arbol === "causas" ? "causa" : "efecto";
      return { cambio: `agregó ${op.padreId ? `${que === "causa" ? "una causa indirecta" : "un efecto indirecto"}` : `${que === "causa" ? "una causa directa" : "un efecto directo"}`}: ${comillas(texto)}`, nuevo: id };
    }

    case "cambiarNodo": {
      const e = buscar(modelo, op.id);
      if (!e || (e.tipo !== "causa" && e.tipo !== "efecto")) return noEsta(op.id, "una causa ni un efecto");
      if (op.texto !== undefined) {
        const texto = limpio(op.texto);
        if (!texto) return vacio("El texto");
        e.nodo.texto = texto;
      }
      if (op.padreId !== undefined) {
        if (op.padreId === e.nodo.id) return { error: "Una causa o un efecto no puede colgar de sí mismo." };
        e.nodo.padreId = op.padreId;
      }
      return { cambio: `cambió ${NOMBRE_ELEMENTO[e.tipo]} ${comillas(e.nodo.texto)}` };
    }

    case "agregarObjetivo": {
      const texto = limpio(op.texto);
      if (!texto) return vacio("El objetivo");
      const id = nuevoId();
      ident.objetivosEspecificos.push({ id, texto, causaIds: [...new Set(op.causaIds)] });
      return { cambio: `agregó el objetivo específico ${comillas(texto)}`, nuevo: id };
    }

    case "cambiarObjetivo": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "objetivo") return noEsta(op.id, "un objetivo específico");
      if (op.texto !== undefined) {
        const texto = limpio(op.texto);
        if (!texto) return vacio("El objetivo");
        e.objetivo.texto = texto;
      }
      if (op.causaIds !== undefined) e.objetivo.causaIds = [...new Set(op.causaIds)];
      return { cambio: `cambió el objetivo ${comillas(e.objetivo.texto)}` };
    }

    case "agregarSitio": {
      const nombre = limpio(op.nombre);
      const municipio = limpio(op.municipio);
      if (!nombre || !municipio) return vacio("El nombre y el municipio del sitio");
      const id = nuevoId();
      modelo.sitios.push({
        id,
        nombre,
        municipio,
        codigoOficial: opcional(op.codigoOficial) ?? null,
        coordenadas: null,
        beneficiarios: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: autor, actualizadoEn: en },
      });
      return { cambio: `agregó el sitio ${comillas(nombre)} en ${municipio}`, nuevo: id };
    }

    case "cambiarSitio": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "sitio") return noEsta(op.id, "un sitio");
      if (e.sitio.afectacion && (
        (op.nombre !== undefined && limpio(op.nombre) !== e.sitio.nombre) ||
        (op.municipio !== undefined && limpio(op.municipio) !== e.sitio.municipio) ||
        (op.codigoOficial !== undefined && (opcional(op.codigoOficial) ?? null) !== e.sitio.codigoOficial)
      )) return { error: "Retira la acreditación de la afectación antes de cambiar la identidad del sitio." };
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del sitio");
        e.sitio.nombre = nombre;
      }
      if (op.municipio !== undefined) {
        const municipio = limpio(op.municipio);
        if (!municipio) return vacio("El municipio del sitio");
        e.sitio.municipio = municipio;
      }
      if (op.codigoOficial !== undefined) e.sitio.codigoOficial = opcional(op.codigoOficial) ?? null;
      return { cambio: `cambió el sitio ${comillas(e.sitio.nombre)}` };
    }

    case "agregarProducto": {
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre del producto");
      const id = nuevoId();
      modelo.preparacion.productos.push({
        id,
        objetivoId: op.objetivoId,
        codigoDnp: opcional(op.codigoDnp) ?? null,
        nombre,
        unidad: opcional(op.unidad) ?? null,
        sitioIds: [...new Set(op.sitioIds)],
        componenteId: op.componenteId,
        indicadores: [],
        actividades: [],
      });
      return { cambio: `agregó el producto ${comillas(nombre)}`, nuevo: id };
    }

    case "cambiarProducto": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "producto") return noEsta(op.id, "un producto");
      const p = e.producto;
      const partes: string[] = [];
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del producto");
        p.nombre = nombre;
      }
      if (op.objetivoId !== undefined) {
        p.objetivoId = op.objetivoId;
        const objetivo = op.objetivoId ? ident.objetivosEspecificos.find((o) => o.id === op.objetivoId) : null;
        partes.push(objetivo ? `lo ató al objetivo ${comillas(objetivo.texto)}` : "lo dejó sin objetivo");
      }
      if (op.codigoDnp !== undefined) {
        p.codigoDnp = opcional(op.codigoDnp) ?? null;
        partes.push(p.codigoDnp ? `le puso el código DNP ${p.codigoDnp}` : "le quitó el código DNP");
      }
      if (op.unidad !== undefined) p.unidad = opcional(op.unidad) ?? null;
      if (op.sitioIds !== undefined) p.sitioIds = [...new Set(op.sitioIds)];
      if (op.componenteId !== undefined) p.componenteId = op.componenteId;
      return { cambio: `cambió el producto ${comillas(p.nombre)}${partes.length > 0 ? `: ${partes.join(", ")}` : ""}` };
    }

    case "agregarIndicador": {
      const e = buscar(modelo, op.productoId);
      if (e?.tipo !== "producto") return noEsta(op.productoId, "un producto");
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre del indicador");
      const id = nuevoId();
      e.producto.indicadores.push({
        id,
        codigoDnp: opcional(op.codigoDnp) ?? null,
        nombre,
        unidad: opcional(op.unidad) ?? null,
        meta: { valor: null, respaldo: { tipo: "sin_respaldo", nota: null }, actualizadoPor: autor, actualizadoEn: en },
      });
      return { cambio: `agregó el indicador ${comillas(nombre)} a ${comillas(e.producto.nombre)}`, nuevo: id };
    }

    case "cambiarIndicador": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "indicador") return noEsta(op.id, "un indicador");
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre del indicador");
        e.indicador.nombre = nombre;
      }
      if (op.codigoDnp !== undefined) e.indicador.codigoDnp = opcional(op.codigoDnp) ?? null;
      if (op.unidad !== undefined) e.indicador.unidad = opcional(op.unidad) ?? null;
      return { cambio: `cambió el indicador ${comillas(e.indicador.nombre)}` };
    }

    case "agregarActividad": {
      const e = buscar(modelo, op.productoId);
      if (e?.tipo !== "producto") return noEsta(op.productoId, "un producto");
      const nombre = limpio(op.nombre);
      if (!nombre) return vacio("El nombre de la actividad");
      const id = nuevoId();
      e.producto.actividades.push({ id, nombre, etapa: op.etapa, cronogramaId: null });
      return { cambio: `agregó la actividad ${comillas(nombre)} a ${comillas(e.producto.nombre)}`, nuevo: id };
    }

    case "cambiarActividad": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "actividad") return noEsta(op.id, "una actividad");
      if (op.nombre !== undefined) {
        const nombre = limpio(op.nombre);
        if (!nombre) return vacio("El nombre de la actividad");
        e.actividad.nombre = nombre;
      }
      if (op.etapa !== undefined) e.actividad.etapa = op.etapa;
      if (op.productoId !== undefined && op.productoId !== e.producto.id) {
        const destino = buscar(modelo, op.productoId);
        if (destino?.tipo !== "producto") return noEsta(op.productoId, "un producto");
        e.producto.actividades = e.producto.actividades.filter((a) => a.id !== e.actividad.id);
        destino.producto.actividades.push(e.actividad);
        return { cambio: `pasó la actividad ${comillas(e.actividad.nombre)} a ${comillas(destino.producto.nombre)}` };
      }
      return { cambio: `cambió la actividad ${comillas(e.actividad.nombre)}` };
    }

    case "agregarAlineacion": {
      const programa = limpio(op.programa);
      if (!programa) return vacio("El programa");
      const id = nuevoId();
      ident.alineacion.push({ id, instrumento: op.instrumento, programa, meta: opcional(op.meta) ?? null });
      return { cambio: `agregó la alineación con ${comillas(programa)}`, nuevo: id };
    }

    case "cambiarAlineacion": {
      const e = buscar(modelo, op.id);
      if (e?.tipo !== "alineacion") return noEsta(op.id, "una alineación");
      if (op.instrumento !== undefined) e.alineacion.instrumento = op.instrumento;
      if (op.programa !== undefined) {
        const programa = limpio(op.programa);
        if (!programa) return vacio("El programa");
        e.alineacion.programa = programa;
      }
      if (op.meta !== undefined) e.alineacion.meta = opcional(op.meta) ?? null;
      return { cambio: `cambió la alineación con ${comillas(e.alineacion.programa)}` };
    }

    case "quitar":
      return quitar(modelo, op.id);

    case "fijarDato": {
      const dato = datoEn(modelo, op.ruta);
      const nombre = nombreDato(modelo, op.ruta);
      if (!dato || !nombre) return { error: "Esa cifra no está en el modelo. Usa los ids del modelo tal como vienen." };
      const esMagnitud = op.ruta.dato === "magnitud";
      if (op.valor !== null && esMagnitud !== (typeof op.valor === "object")) {
        return { error: esMagnitud ? "La magnitud lleva cantidad, unidad y año." : `${nombre} es un número.` };
      }
      if (typeof op.valor === "number" && op.ruta.dato !== "meta" && op.valor < 0) return { error: `${nombre} no puede ser negativa.` };
      const antes = dato.valor;
      Object.assign(dato, { valor: op.valor, respaldo: op.respaldo, actualizadoPor: autor, actualizadoEn: en });
      const mismo = JSON.stringify(antes) === JSON.stringify(op.valor);
      return {
        cambio: mismo
          ? `dejó ${nombre} ${RESPALDO_TEXTO[op.respaldo.tipo]}`
          : `fijó ${nombre} en ${valorTexto(op.valor)} (${RESPALDO_TEXTO[op.respaldo.tipo]})`,
      };
    }
  }
}

/**
 * Quita un elemento y lo que dependía de él: una causa o un efecto directo se
 * lleva sus indirectos, un objetivo deja sus productos sin objetivo, un sitio
 * sale de los productos y una causa sale de los objetivos que la atendían.
 */
function quitar(modelo: ModeloMga, id: string): Paso {
  const e = buscar(modelo, id);
  if (!e) return { error: `No hay nada con el id ${id} en el modelo. Usa los ids del modelo tal como vienen.` };
  const ident = modelo.identificacion;
  const texto = comillas(textoDe(e));
  switch (e.tipo) {
    case "causa":
    case "efecto": {
      const arbol = e.tipo === "causa" ? "causas" : "efectos";
      const fuera = new Set([id, ...ident[arbol].filter((n) => n.padreId === id).map((n) => n.id)]);
      ident[arbol] = ident[arbol].filter((n) => !fuera.has(n.id));
      if (e.tipo === "causa") {
        for (const o of ident.objetivosEspecificos) o.causaIds = o.causaIds.filter((c) => !fuera.has(c));
      }
      const hijos = fuera.size - 1;
      return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}${hijos > 0 ? ` con ${hijos === 1 ? (e.tipo === "causa" ? "su indirecta" : "su indirecto") : `sus ${hijos} ${e.tipo === "causa" ? "indirectas" : "indirectos"}`}` : ""}` };
    }
    case "objetivo":
      ident.objetivosEspecificos = ident.objetivosEspecificos.filter((o) => o.id !== id);
      for (const p of modelo.preparacion.productos) if (p.objetivoId === id) p.objetivoId = null;
      break;
    case "sitio":
      modelo.sitios = modelo.sitios.filter((s) => s.id !== id);
      for (const p of modelo.preparacion.productos) p.sitioIds = p.sitioIds.filter((s) => s !== id);
      break;
    case "producto":
      modelo.preparacion.productos = modelo.preparacion.productos.filter((p) => p.id !== id);
      break;
    case "indicador":
      e.producto.indicadores = e.producto.indicadores.filter((i) => i.id !== id);
      break;
    case "actividad":
      e.producto.actividades = e.producto.actividades.filter((a) => a.id !== id);
      break;
    case "alineacion":
      ident.alineacion = ident.alineacion.filter((a) => a.id !== id);
      break;
  }
  return { cambio: `quitó ${NOMBRE_ELEMENTO[e.tipo]} ${texto}` };
}

/** Si un respaldo lo dejó el equipo o una cita: lo que Hugo no pisa con otro valor. */
export function respaldoFijado(respaldo: Respaldo): boolean {
  return respaldo.tipo !== "sin_respaldo";
}
