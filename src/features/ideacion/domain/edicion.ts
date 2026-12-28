import { buscarDocumento, parecidos } from "./documento-de-fuente";
import type { CambioPerfil, FuenteIdea, MensajeIdea, PerfilIdea, SoporteIdea } from "@/db/schema";
import { citasEnTexto, citasFueraDeRango, dondeSeCita, renumerarCitas } from "./citas";
import { costoSinValor, fraseVacia, pareceMarcador } from "./forma";
import { claveUrl } from "@/lib/url";
import { textoRangoCosto } from "./rango-costo";
import { enumerar } from "@/lib/formato";

/**
 * Lo que Hugo puede cambiar en la ficha desde el hilo sin lanzar otra versión.
 * La clasificación, la modalidad, la localización, el vínculo con la
 * emergencia (ponerlo o quitarlo) y una alternativa distinta cambian el
 * proyecto y van por ajuste.
 */

/** Campos de texto que Hugo puede reescribir. Los de lista se reescriben por posición. */
export const CAMPOS_EDITABLES = {
  nombre: { etiqueta: "Nombre", lista: false, frase: true },
  resumen: { etiqueta: "Resumen", lista: false, frase: true },
  problema: { etiqueta: "Problema central", lista: false, frase: true },
  objetivoGeneral: { etiqueta: "Objetivo general", lista: false, frase: true },
  causas: { etiqueta: "Causa", lista: true, frase: true },
  efectos: { etiqueta: "Efecto", lista: true, frase: true },
  objetivosEspecificos: { etiqueta: "Objetivo específico", lista: true, frase: true },
  alternativa: { etiqueta: "Alternativa propuesta", lista: false, frase: true },
  productos: { etiqueta: "Producto", lista: true, frase: false },
  poblacion: { etiqueta: "Población beneficiaria", lista: false, frase: true },
  localizacion: { etiqueta: "Localización", lista: false, frase: false },
  vinculoEmergencia: { etiqueta: "Vínculo con la emergencia", lista: false, frase: true },
  justificacion: { etiqueta: "Justificación de la clasificación", lista: false, frase: true },
} as const;

export type CampoEditable = keyof typeof CAMPOS_EDITABLES;
export const CLAVES_CAMPOS_EDITABLES = Object.keys(CAMPOS_EDITABLES) as [CampoEditable, ...CampoEditable[]];

export const esCampoEditable = (campo: unknown): campo is CampoEditable =>
  typeof campo === "string" && Object.hasOwn(CAMPOS_EDITABLES, campo);

/** Listas de textos donde Hugo puede agregar o quitar elementos, con cuántos admite la plantilla. */
export const LISTAS_DE_TEXTO = {
  causas: { etiqueta: "Causa", min: 2, max: 5, frase: true },
  efectos: { etiqueta: "Efecto", min: 2, max: 5, frase: true },
  objetivosEspecificos: { etiqueta: "Objetivo específico", min: 1, max: 6, frase: true },
  productos: { etiqueta: "Producto", min: 1, max: 10, frase: false },
  vacios: { etiqueta: "Dato por confirmar", min: 0, max: 15, frase: true },
} as const;

export type ListaDeTexto = keyof typeof LISTAS_DE_TEXTO;
export const CLAVES_LISTAS_DE_TEXTO = Object.keys(LISTAS_DE_TEXTO) as [ListaDeTexto, ...ListaDeTexto[]];

/** Listas de registros: se agregan enteros y se quitan por posición. */
export const LISTAS_DE_REGISTROS = {
  fuentes: { etiqueta: "Fuente" },
  alineacion: { etiqueta: "Alineación" },
  soportes: { etiqueta: "Soporte" },
} as const;

export type ListaDeRegistros = keyof typeof LISTAS_DE_REGISTROS;
export const CLAVES_LISTAS = [...CLAVES_LISTAS_DE_TEXTO, ...(Object.keys(LISTAS_DE_REGISTROS) as ListaDeRegistros[])] as [
  ListaDeTexto | ListaDeRegistros,
  ...(ListaDeTexto | ListaDeRegistros)[],
];

/** Campos que no son texto: se cambian enteros. */
export const CAMPOS_DE_VALOR = {
  poblacionCifra: { etiqueta: "Cifra de población" },
  costoEstimado: { etiqueta: "Costo estimado" },
} as const;

type CampoDeValor = keyof typeof CAMPOS_DE_VALOR;

/** Lo que Hugo pide cambiar en un campo de texto: su texto final. */
export type CambioPedido = { campo: CampoEditable; indice: number | null; texto: string };

/** Una operación de Hugo sobre la ficha (ver `operacionFichaSchema` en `schemas.ts`). */
export type OperacionFicha =
  | ({ operacion: "reescribir" } & CambioPedido)
  | { operacion: "agregar"; campo: ListaDeTexto; texto: string }
  | { operacion: "quitar"; campo: ListaDeTexto | ListaDeRegistros; indice: number }
  | { operacion: "cifraPoblacion"; cantidad: number | null; fuente: string | null }
  | { operacion: "costo"; rango: string | null; base: string | null }
  | ({ operacion: "agregarFuente" } & FuenteIdea)
  | ({ operacion: "corregirFuente"; indice: number; documento?: string | null } & Pick<FuenteIdea, "titulo" | "aporta">)
  | { operacion: "agregarAlineacion"; instrumento: string; como: string }
  | ({ operacion: "agregarSoporte" } & SoporteIdea);

/**
 * Contra qué se comprueban las fuentes: las URL que Hugo puede citar (las de
 * la investigación, las del perfil y las de sus búsquedas del turno) y los
 * documentos del expediente y de la biblioteca.
 */
export type ContextoEdicion = { urls: Iterable<string>; documentos: Iterable<string> };

/** Lo que salió de aplicar las operaciones: el perfil, lo que cambió, lo rechazado y lo que Hugo debe revisar. */
export type ResultadoEdicion = {
  perfil: PerfilIdea;
  cambios: CambioPerfil[];
  /** `n` es la posición (desde 1) de la operación en el pedido. */
  rechazos: { n: number; motivo: string }[];
  avisos: string[];
};

const etiquetaDeCampo = (campo: string): string | null =>
  (esCampoEditable(campo) && CAMPOS_EDITABLES[campo].etiqueta) ||
  (Object.hasOwn(LISTAS_DE_TEXTO, campo) && LISTAS_DE_TEXTO[campo as ListaDeTexto].etiqueta) ||
  (Object.hasOwn(LISTAS_DE_REGISTROS, campo) && LISTAS_DE_REGISTROS[campo as ListaDeRegistros].etiqueta) ||
  (Object.hasOwn(CAMPOS_DE_VALOR, campo) && CAMPOS_DE_VALOR[campo as CampoDeValor].etiqueta) ||
  null;

/** Etiqueta para mostrar el cambio: "Problema central", "Causa 2", "Fuente 3 (nueva)" o "Causa 2 (quitada)". */
export function etiquetaCambio(campo: string, indice: number | null, operacion?: CambioPerfil["operacion"]): string {
  const etiqueta = etiquetaDeCampo(campo);
  if (!etiqueta) return campo;
  const conPosicion = indice ? `${etiqueta} ${indice}` : etiqueta;
  if (operacion === "agregar") return `${conPosicion} (nueva)`;
  if (operacion === "quitar") return `${conPosicion} (quitada)`;
  return conPosicion;
}

/** Valor actual de un campo de texto. Null si el campo no existe o el índice no está en la lista. */
export function leerCampo(perfil: PerfilIdea, campo: CampoEditable, indice: number | null): string | null {
  switch (campo) {
    case "causas":
    case "efectos":
    case "objetivosEspecificos":
      return indice ? (perfil[campo][indice - 1] ?? null) : null;
    case "productos":
      return indice ? (perfil.alternativa.productos[indice - 1] ?? null) : null;
    case "alternativa":
      return perfil.alternativa.descripcion;
    case "poblacion":
      return perfil.poblacion.descripcion;
    case "justificacion":
      return perfil.clasificacion.justificacion;
    case "vinculoEmergencia":
      return perfil.vinculoEmergencia;
    default:
      return perfil[campo];
  }
}

const reemplazar = (lista: string[], indice: number, texto: string) => lista.map((v, i) => (i === indice - 1 ? texto : v));

function escribirCampo(perfil: PerfilIdea, campo: CampoEditable, indice: number | null, texto: string): PerfilIdea {
  switch (campo) {
    case "causas":
    case "efectos":
    case "objetivosEspecificos":
      return { ...perfil, [campo]: reemplazar(perfil[campo], indice!, texto) };
    case "productos":
      return { ...perfil, alternativa: { ...perfil.alternativa, productos: reemplazar(perfil.alternativa.productos, indice!, texto) } };
    case "alternativa":
      return { ...perfil, alternativa: { ...perfil.alternativa, descripcion: texto } };
    case "poblacion":
      return { ...perfil, poblacion: { ...perfil.poblacion, descripcion: texto } };
    case "justificacion":
      return { ...perfil, clasificacion: { ...perfil.clasificacion, justificacion: texto } };
    default:
      return { ...perfil, [campo]: texto };
  }
}

type Lista = ListaDeTexto | ListaDeRegistros;

function leerLista(perfil: PerfilIdea, campo: Lista): unknown[] {
  return campo === "productos" ? perfil.alternativa.productos : perfil[campo];
}

function escribirLista(perfil: PerfilIdea, campo: Lista, lista: unknown[]): PerfilIdea {
  if (campo === "productos") return { ...perfil, alternativa: { ...perfil.alternativa, productos: lista as string[] } };
  return { ...perfil, [campo]: lista };
}

type ValorDeCampo = { cantidad: number | null; fuente: string | null } | PerfilIdea["costoEstimado"];

function leerValor(perfil: PerfilIdea, campo: CampoDeValor): ValorDeCampo {
  if (campo === "costoEstimado") return perfil.costoEstimado;
  return { cantidad: perfil.poblacion.cantidad, fuente: perfil.poblacion.fuente };
}

function escribirValor(perfil: PerfilIdea, campo: CampoDeValor, valor: unknown): PerfilIdea {
  if (campo === "costoEstimado") return { ...perfil, costoEstimado: valor as PerfilIdea["costoEstimado"] };
  const { cantidad, fuente } = valor as { cantidad: number | null; fuente: string | null };
  return { ...perfil, poblacion: { ...perfil.poblacion, cantidad, fuente } };
}

/** Cómo se muestra un elemento o un valor en el antes y después. */
export function textoDeValor(campo: string, valor: unknown): string {
  if (typeof valor === "string") return valor;
  if (valor === null || valor === undefined) return campo === "costoEstimado" ? "Sin estimar" : "Sin cifra";
  const v = valor as Record<string, unknown>;
  switch (campo) {
    case "fuentes": {
      const donde = v.url ?? v.documento;
      return `${v.titulo}${donde ? ` (${donde})` : ""}: ${v.aporta}`;
    }
    case "alineacion":
      return `${v.instrumento}: ${v.como}`;
    case "soportes":
      return `${v.documento}. Lo expide ${v.expide}. ${v.motivo}`;
    case "costoEstimado":
      return `${textoRangoCosto(String(v.rango))}. Base: ${v.base}`;
    case "poblacionCifra":
      return v.cantidad === null ? "Sin cifra" : `${Number(v.cantidad).toLocaleString("es-CO")} personas. Fuente: ${v.fuente}`;
    default:
      return JSON.stringify(valor);
  }
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const normalizar = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
const URL_EN_TEXTO = /https?:\/\/[^\s)>\]]+/g;

/** Las URL que aparecen en un texto, sin la puntuación que las cierra. */
export function urlsEnTexto(texto: string | null | undefined): string[] {
  return (texto ?? "").match(URL_EN_TEXTO)?.map((u) => u.replace(/[.,;:]+$/, "")) ?? [];
}

/**
 * Aplica al perfil las operaciones de Hugo, una por una y en orden, como las
 * revisaría la plantilla: cada texto con contenido real, las listas dentro de
 * sus topes y cada cifra o fuente atada a una URL o un documento que Hugo pudo
 * consultar. Una operación que no pasa no se aplica y vuelve con su motivo,
 * para que Hugo la corrija. Los avisos son lo que el cambio arrastra.
 */
export function aplicarOperaciones(perfil: PerfilIdea, operaciones: OperacionFicha[], contexto: ContextoEdicion): ResultadoEdicion {
  const urls = new Set([...contexto.urls].map(claveUrl).filter((u) => u !== null));
  const documentos = [...contexto.documentos];
  const documentoDesconocido = (nombre: string | null) => {
    const opciones = nombre ? parecidos(nombre, documentos) : [];
    return (
      "El documento no está en el expediente ni en la biblioteca: usa su nombre exacto o una URL que hayas consultado." +
      (opciones.length > 0 ? ` Se parecen: ${opciones.map((o) => `«${o}»`).join(", ")}.` : "")
    );
  };
  const urlConocida = (url: string) => {
    const clave = claveUrl(url);
    return clave !== null && urls.has(clave);
  };
  const errorCitas = (texto: string, totalFuentes: number) => {
    const fuera = citasFueraDeRango(texto, totalFuentes);
    if (fuera.length === 0) return null;
    return totalFuentes === 0
      ? "El texto incluye citas [n], pero la lista de fuentes está vacía. Agrega la fuente primero con agregarFuente."
      : `La cita [${fuera.join(", ")}] no existe en fuentes (hay ${totalFuentes}). Agrega la fuente primero con agregarFuente o usa su posición actual.`;
  };

  let resultado = perfil;
  const cambios: CambioPerfil[] = [];
  const rechazos: ResultadoEdicion["rechazos"] = [];
  const avisos = new Set<string>();

  for (const [i, op] of operaciones.entries()) {
    const rechazar = (motivo: string) => rechazos.push({ n: i + 1, motivo });

    switch (op.operacion) {
      case "reescribir": {
        if (!esCampoEditable(op.campo)) {
          rechazar(`El campo ${op.campo} no se reescribe desde el chat.`);
          break;
        }
        const { lista, frase, etiqueta } = CAMPOS_EDITABLES[op.campo];
        const posicion = lista ? op.indice : null;
        const antes = leerCampo(resultado, op.campo, posicion);
        const despues = op.texto.trim();
        if (antes === null) {
          rechazar(
            op.campo === "vinculoEmergencia"
              ? "La idea no tiene vínculo con la emergencia: ponerlo cambia la modalidad y va por ajuste."
              : `${etiquetaCambio(op.campo, posicion)} no existe. Para sumar un elemento usa agregar.`,
          );
          break;
        }
        if (antes === despues) break;
        if (frase ? fraseVacia(despues) : pareceMarcador(despues)) {
          rechazar(`El texto de ${etiqueta} no tiene contenido real.`);
          break;
        }
        if ((op.campo === "nombre" || op.campo === "localizacion") && citasEnTexto(despues).length > 0) {
          rechazar(`${etiqueta} no lleva citas [n].`);
          break;
        }
        const citaInvalida = errorCitas(despues, resultado.fuentes.length);
        if (citaInvalida) {
          rechazar(citaInvalida);
          break;
        }
        resultado = escribirCampo(resultado, op.campo, posicion, despues);
        // Si Hugo reescribe el mismo campo dos veces, cuenta el último texto.
        const previo = cambios.findIndex((c) => !c.operacion && c.campo === op.campo && c.indice === posicion);
        if (previo === -1) cambios.push({ campo: op.campo, indice: posicion, antes, despues });
        else cambios[previo] = { ...cambios[previo], despues };
        if (op.campo === "problema") avisos.add("Cambió el problema central: revisa que el objetivo general lo diga en positivo y que el nombre y el resumen cuenten lo mismo.");
        if (op.campo === "causas") avisos.add("Cambió una causa: revisa que su objetivo específico la siga atacando.");
        break;
      }

      case "agregar": {
        const { etiqueta, max, frase } = LISTAS_DE_TEXTO[op.campo];
        const lista = leerLista(resultado, op.campo) as string[];
        const texto = op.texto.trim();
        if (frase ? fraseVacia(texto) : pareceMarcador(texto)) {
          rechazar(`El texto de la ${etiqueta.toLowerCase()} nueva no tiene contenido real.`);
          break;
        }
        if (lista.some((v) => normalizar(v) === normalizar(texto))) {
          rechazar(`Esa ${etiqueta.toLowerCase()} ya está en la lista.`);
          break;
        }
        if (lista.length >= max) {
          rechazar(`La plantilla admite hasta ${max} en ${etiqueta.toLowerCase()}: quita o une una antes de agregar.`);
          break;
        }
        const citaInvalida = errorCitas(texto, resultado.fuentes.length);
        if (citaInvalida) {
          rechazar(citaInvalida);
          break;
        }
        resultado = escribirLista(resultado, op.campo, [...lista, texto]);
        cambios.push({ campo: op.campo, indice: lista.length + 1, antes: "", despues: texto, operacion: "agregar" });
        if (op.campo === "causas") avisos.add("Agregaste una causa: agrega el objetivo específico que la ataca.");
        break;
      }

      case "quitar": {
        const lista = leerLista(resultado, op.campo);
        const elemento = lista[op.indice - 1];
        const etiqueta = etiquetaDeCampo(op.campo) ?? op.campo;
        if (elemento === undefined) {
          rechazar(`${etiqueta} ${op.indice} no existe.`);
          break;
        }
        const min = Object.hasOwn(LISTAS_DE_TEXTO, op.campo) ? LISTAS_DE_TEXTO[op.campo as ListaDeTexto].min : 0;
        if (lista.length - 1 < min) {
          rechazar(`La plantilla pide al menos ${min} en ${etiqueta.toLowerCase()}: reescribe en vez de quitar.`);
          break;
        }
        const citadaEn = op.campo === "fuentes" ? dondeSeCita(resultado, op.indice) : [];
        if (citadaEn.length > 0) {
          rechazar(
            `La fuente ${op.indice} está citada como [${op.indice}] en ${enumerar(citadaEn)}. Reescribe esos textos sin el dato, ` +
              "con otra fuente o pasa el dato a vacíos, y después quítala.",
          );
          break;
        }
        resultado = escribirLista(resultado, op.campo, lista.filter((_, n) => n !== op.indice - 1));
        // Las fuentes que seguían bajan una posición: sus citas también.
        if (op.campo === "fuentes") resultado = renumerarCitas(resultado, (n) => (n > op.indice ? n - 1 : n));
        const registro = typeof elemento !== "string";
        cambios.push({
          campo: op.campo,
          indice: op.indice,
          antes: textoDeValor(op.campo, elemento),
          despues: "",
          operacion: "quitar",
          ...(registro ? { valorAntes: elemento } : {}),
        });
        if (op.campo === "causas") avisos.add("Quitaste una causa: quita o reescribe el objetivo específico que la atacaba.");
        if (op.campo === "fuentes") {
          avisos.add("Quitaste una fuente: las que seguían bajaron una posición y sus citas [n] en los textos se renumeraron. Usa las posiciones nuevas.");
        }
        break;
      }

      case "cifraPoblacion": {
        const fuente = op.fuente?.trim() || null;
        if (op.cantidad !== null && (!Number.isInteger(op.cantidad) || op.cantidad <= 0)) {
          rechazar("La cifra de población es un número entero de personas mayor que cero, o null para quitarla.");
          break;
        }
        if (op.cantidad !== null && (!fuente || pareceMarcador(fuente))) {
          rechazar("Una cifra de población lleva su fuente. Si no la tiene, déjala en null y pon el dato en vacíos.");
          break;
        }
        const sinConocer = urlsEnTexto(fuente).filter((u) => !urlConocida(u));
        if (sinConocer.length > 0) {
          rechazar(`La fuente cita una URL que no salió en la investigación ni en tus búsquedas: ${sinConocer.join(", ")}.`);
          break;
        }
        const despues = { cantidad: op.cantidad, fuente: op.cantidad === null ? null : fuente };
        cambiarValor("poblacionCifra", despues);
        if (op.cantidad !== null && !resultado.fuentes.some((f) => fuente?.includes(f.url ?? "\0") || fuente?.includes(f.titulo))) {
          avisos.add("La fuente de la cifra de población no está en la lista de fuentes: agrégala con agregarFuente.");
        }
        break;
      }

      case "costo": {
        const rango = op.rango?.trim() || null;
        const base = op.base?.trim() || "";
        if (rango !== null && costoSinValor(rango)) {
          rechazar("El costo es un orden de magnitud en pesos, como rango. Si no hay base para estimarlo, déjalo en null.");
          break;
        }
        if (rango !== null && fraseVacia(base)) {
          rechazar("El costo estimado lleva su base: proyectos similares, precios de referencia o cotizaciones.");
          break;
        }
        const citaBaseInvalida = rango !== null ? errorCitas(base, resultado.fuentes.length) : null;
        if (citaBaseInvalida) {
          rechazar(citaBaseInvalida);
          break;
        }
        cambiarValor("costoEstimado", rango === null ? null : { rango, base });
        break;
      }

      case "agregarFuente": {
        const fuente: FuenteIdea = {
          titulo: op.titulo.trim(),
          url: op.url?.trim() || null,
          // Queda con el nombre guardado, que es el que reconoce el cotejo de cifras.
          documento: op.documento?.trim() ? (buscarDocumento(op.documento, documentos) ?? op.documento.trim()) : null,
          aporta: op.aporta.trim(),
        };
        if (pareceMarcador(fuente.titulo) || fraseVacia(fuente.aporta)) {
          rechazar("La fuente lleva su título y qué dato concreto aporta a la idea.");
          break;
        }
        if (fuente.url ? !urlConocida(fuente.url) : !fuente.documento || !documentos.includes(fuente.documento)) {
          rechazar(
            fuente.url
              ? "Esa URL no salió en la investigación ni en tus búsquedas de este turno: búscala primero o deja el dato en vacíos."
              : documentoDesconocido(fuente.documento),
          );
          break;
        }
        if (resultado.fuentes.some((f) => (fuente.url ? f.url === fuente.url : f.documento === fuente.documento) && normalizar(f.aporta) === normalizar(fuente.aporta))) {
          rechazar("Esa fuente ya está en la lista con el mismo dato.");
          break;
        }
        agregarRegistro("fuentes", fuente);
        break;
      }

      case "corregirFuente": {
        // La descripción y, si no es una página, el archivo de donde sale. Las citas [n] no se mueven.
        const antes = resultado.fuentes[op.indice - 1];
        if (!antes) {
          rechazar(`La fuente ${op.indice} no existe.`);
          break;
        }
        const pedido = op.documento?.trim();
        const documento = pedido ? buscarDocumento(pedido, documentos) : antes.documento;
        if (pedido && (antes.url || !documento)) {
          rechazar(antes.url ? "Esa fuente es una página de internet: no lleva documento." : documentoDesconocido(pedido));
          break;
        }
        const despues: FuenteIdea = { ...antes, titulo: op.titulo.trim(), documento, aporta: op.aporta.trim() };
        if (pareceMarcador(despues.titulo) || fraseVacia(despues.aporta)) {
          rechazar("La fuente lleva su título y qué dato concreto aporta a la idea.");
          break;
        }
        if (igual(antes, despues)) break;
        resultado = escribirLista(resultado, "fuentes", resultado.fuentes.map((f, n) => (n === op.indice - 1 ? despues : f)));
        cambios.push({
          campo: "fuentes",
          indice: op.indice,
          antes: textoDeValor("fuentes", antes),
          despues: textoDeValor("fuentes", despues),
          valorAntes: antes,
          valorDespues: despues,
        });
        break;
      }

      case "agregarAlineacion": {
        const registro = { instrumento: op.instrumento.trim(), como: op.como.trim() };
        if (pareceMarcador(registro.instrumento) || fraseVacia(registro.como)) {
          rechazar("La alineación lleva el instrumento (plan de desarrollo, plan sectorial...) y cómo se alinea.");
          break;
        }
        const citaComoInvalida = errorCitas(registro.como, resultado.fuentes.length);
        if (citaComoInvalida) {
          rechazar(citaComoInvalida);
          break;
        }
        agregarRegistro("alineacion", registro);
        break;
      }

      case "agregarSoporte": {
        const registro: SoporteIdea = { documento: op.documento.trim(), expide: op.expide.trim(), motivo: op.motivo.trim() };
        if (pareceMarcador(registro.documento) || pareceMarcador(registro.expide) || fraseVacia(registro.motivo)) {
          rechazar("El soporte lleva el documento, quién lo expide y qué requisito o norma lo pide.");
          break;
        }
        if (resultado.soportes.some((s) => normalizar(s.documento) === normalizar(registro.documento))) {
          rechazar("Ese soporte ya está en la lista.");
          break;
        }
        agregarRegistro("soportes", registro);
        break;
      }
    }
  }

  return { perfil: resultado, cambios, rechazos, avisos: [...avisos] };

  function cambiarValor(campo: CampoDeValor, despues: ValorDeCampo) {
    const antes = leerValor(resultado, campo);
    if (igual(antes, despues)) return;
    resultado = escribirValor(resultado, campo, despues);
    const previo = cambios.findIndex((c) => !c.operacion && c.campo === campo);
    const cambio: CambioPerfil = {
      campo,
      indice: null,
      antes: textoDeValor(campo, antes),
      despues: textoDeValor(campo, despues),
      valorAntes: antes,
      valorDespues: despues,
    };
    if (previo === -1) cambios.push(cambio);
    else cambios[previo] = { ...cambio, antes: cambios[previo].antes, valorAntes: cambios[previo].valorAntes };
  }

  function agregarRegistro(campo: ListaDeRegistros, registro: object) {
    const lista = leerLista(resultado, campo);
    resultado = escribirLista(resultado, campo, [...lista, registro]);
    cambios.push({ campo, indice: lista.length + 1, antes: "", despues: textoDeValor(campo, registro), operacion: "agregar", valorDespues: registro });
  }
}

/**
 * Suma los cambios de una llamada a los de las anteriores del mismo turno. Un
 * campo sin posición que se cambia otra vez queda como un solo cambio, con el
 * antes original y el último después, y desaparece si volvió a como estaba.
 * Un elemento que se agregó y se quitó en el mismo turno no deja rastro.
 */
export function sumarCambios(previos: CambioPerfil[], nuevos: CambioPerfil[]): CambioPerfil[] {
  const resultado = [...previos];
  for (const cambio of nuevos) {
    if (cambio.operacion === "quitar") {
      const quitado = cambio.valorAntes ?? cambio.antes;
      const agregado = resultado.findLastIndex(
        (c) => c.operacion === "agregar" && c.campo === cambio.campo && igual(c.valorDespues ?? c.despues, quitado),
      );
      if (agregado !== -1) {
        resultado.splice(agregado, 1);
        continue;
      }
    }
    const n = cambio.operacion || cambio.indice !== null ? -1 : resultado.findIndex((c) => !c.operacion && c.indice === null && c.campo === cambio.campo);
    if (n === -1) {
      resultado.push(cambio);
      continue;
    }
    const unido = { ...cambio, antes: resultado[n].antes, valorAntes: resultado[n].valorAntes };
    if (unido.valorAntes === undefined) delete unido.valorAntes;
    if (unido.antes === unido.despues && igual(unido.valorAntes, unido.valorDespues)) resultado.splice(n, 1);
    else resultado[n] = unido;
  }
  return resultado;
}

/**
 * Instrucción para el ideador cuando los cambios no se pueden aplicar en el
 * sitio (la idea se aprobó mientras Hugo los hacía): pide la nueva versión
 * con esos cambios tal cual.
 */
export function ajusteDesdeCambios(cambios: CambioPerfil[]): string {
  const lineas = cambios.map((c) => {
    const etiqueta = etiquetaCambio(c.campo, c.indice);
    if (c.operacion === "agregar") return `- Agrega en ${etiqueta}: «${c.despues}»`;
    if (c.operacion === "quitar") return `- Quita ${etiqueta}: «${c.antes}»`;
    return `- ${etiqueta}: «${c.despues}»`;
  });
  return `Haz estos cambios en el perfil y usa los textos tal cual. Ajusta solo lo que los cambios arrastran y deja el resto de la idea igual.\n${lineas.join("\n")}`;
}

/**
 * Si entre las dos fichas solo cambió el nombre: es lo único que se cambia en
 * una idea ya aprobada sin rehacerla.
 */
export function soloCambiaNombre(base: PerfilIdea, nuevo: PerfilIdea): boolean {
  return base.nombre !== nuevo.nombre && igual({ ...base, nombre: "" }, { ...nuevo, nombre: "" });
}

/**
 * Deshace los cambios de una edición de Hugo, del último al primero. Solo
 * toca lo que sigue como Hugo lo dejó: si un campo se volvió a cambiar
 * después, se queda con el cambio más reciente. Un elemento agregado se busca
 * por su contenido, porque otro cambio pudo moverlo de posición, y uno
 * quitado vuelve a su posición si todavía cabe ahí. Al devolver o sacar una
 * fuente, las citas `[n]` de los textos se corren con ella.
 */
export function revertirEdicion(perfil: PerfilIdea, cambios: CambioPerfil[]): { perfil: PerfilIdea; revertidos: CambioPerfil[] } {
  let resultado = perfil;
  const revertidos: CambioPerfil[] = [];
  for (const cambio of [...cambios].reverse()) {
    const { campo } = cambio;
    if (cambio.operacion) {
      if (!Object.hasOwn(LISTAS_DE_TEXTO, campo) && !Object.hasOwn(LISTAS_DE_REGISTROS, campo)) continue;
      const lista = leerLista(resultado, campo as Lista);
      if (cambio.operacion === "agregar") {
        const agregado = cambio.valorDespues ?? cambio.despues;
        const posicion = lista.findLastIndex((v) => igual(v, agregado));
        if (posicion === -1) continue;
        // Una fuente que un texto posterior cita se queda: quitarla dejaría ese dato sin fuente.
        if (campo === "fuentes" && dondeSeCita(resultado, posicion + 1).length > 0) continue;
        resultado = escribirLista(resultado, campo as Lista, lista.filter((_, n) => n !== posicion));
        if (campo === "fuentes") resultado = renumerarCitas(resultado, (n) => (n > posicion + 1 ? n - 1 : n));
      } else {
        const quitado = cambio.valorAntes ?? cambio.antes;
        if (lista.some((v) => igual(v, quitado))) continue;
        const posicion = Math.min((cambio.indice ?? lista.length + 1) - 1, lista.length);
        // Las citas a las fuentes que quedan detrás de la devuelta suben una posición.
        if (campo === "fuentes") resultado = renumerarCitas(resultado, (n) => (n > posicion ? n + 1 : n));
        resultado = escribirLista(resultado, campo as Lista, [...lista.slice(0, posicion), quitado, ...lista.slice(posicion)]);
      }
    } else if (Object.hasOwn(LISTAS_DE_REGISTROS, campo)) {
      const lista = leerLista(resultado, campo as Lista);
      const posicion = lista.findIndex((v) => igual(v, cambio.valorDespues));
      if (posicion === -1) continue;
      resultado = escribirLista(resultado, campo as Lista, lista.map((v, n) => (n === posicion ? cambio.valorAntes : v)));
    } else if (Object.hasOwn(CAMPOS_DE_VALOR, campo)) {
      if (!igual(leerValor(resultado, campo as CampoDeValor), cambio.valorDespues)) continue;
      resultado = escribirValor(resultado, campo as CampoDeValor, cambio.valorAntes);
    } else if (esCampoEditable(campo)) {
      const posicion = CAMPOS_EDITABLES[campo].lista ? cambio.indice : null;
      if (leerCampo(resultado, campo, posicion) !== cambio.despues) continue;
      resultado = escribirCampo(resultado, campo, posicion, cambio.antes);
    } else {
      continue;
    }
    revertidos.unshift(cambio);
  }
  return { perfil: resultado, revertidos };
}

/**
 * Los campos que Hugo cambió en la ficha desde el hilo después del último
 * dictamen del validador, como etiquetas y sin repetir. El dictamen es el de
 * la ideación o, si Hugo validó desde el hilo, el de su último mensaje con
 * `validacion`: lo de antes ya lo revisó, salvo lo que el equipo deshizo
 * después, que dejó otra vez un texto distinto del revisado.
 */
export function camposEditados(conversacion: MensajeIdea[]): string[] {
  const ultima = conversacion.findLastIndex((m) => m.de === "hugo" && m.validacion);
  const validadoEn = ultima === -1 ? null : conversacion[ultima].en;
  const etiquetas = conversacion.flatMap((m, k) => {
    if (m.de !== "hugo" || !m.edicion?.length) return [];
    const deshechaDespues = m.deshecha && validadoEn !== null && m.deshecha.en > validadoEn;
    let pendientes: CambioPerfil[];
    if (k < ultima) pendientes = deshechaDespues ? m.edicion : [];
    else if (k === ultima) pendientes = m.deshecha ? m.edicion : m.edicion.slice(m.validacion!.cambiosRevisados);
    else pendientes = m.deshecha ? [] : m.edicion;
    return pendientes.map((c) => etiquetaCambio(c.campo, c.indice, c.operacion));
  });
  return [...new Set(etiquetas)];
}
