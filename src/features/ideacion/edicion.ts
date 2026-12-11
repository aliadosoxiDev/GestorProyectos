import type { CambioPerfil, MensajeIdea, PerfilIdea } from "@/db/schema";
import { fraseVacia, pareceMarcador } from "./forma";

/**
 * Campos del perfil que Hugo puede reescribir en el hilo sin lanzar otra
 * versión. Son de redacción: la clasificación, las cifras, las fuentes y la
 * cantidad de causas u objetivos cambian el alcance y van por ajuste.
 */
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

/** Lo que Hugo pide cambiar: el texto final del campo o del elemento de la lista. */
export type CambioPedido = { campo: CampoEditable; indice: number | null; texto: string };

/** Etiqueta para mostrar el cambio: "Problema central" o "Causa 2". */
export function etiquetaCambio(campo: string, indice: number | null): string {
  if (!esCampoEditable(campo)) return campo;
  const { etiqueta, lista } = CAMPOS_EDITABLES[campo];
  return lista && indice ? `${etiqueta} ${indice}` : etiqueta;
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

/**
 * Aplica al perfil los cambios de redacción que pidió Hugo. Descarta los que
 * apuntan a un elemento que no existe, los que no cambian nada y los que
 * dejarían el campo sin contenido real. El vínculo con la emergencia solo se
 * reescribe si ya existe: ponerlo o quitarlo cambia la modalidad.
 */
export function aplicarCambios(perfil: PerfilIdea, pedidos: CambioPedido[]): { perfil: PerfilIdea; cambios: CambioPerfil[] } {
  let resultado = perfil;
  const cambios: CambioPerfil[] = [];
  for (const { campo, indice, texto } of pedidos) {
    if (!esCampoEditable(campo)) continue;
    const { lista, frase } = CAMPOS_EDITABLES[campo];
    const posicion = lista ? indice : null;
    const antes = leerCampo(resultado, campo, posicion);
    const despues = texto.trim();
    if (antes === null || antes === despues) continue;
    if (frase ? fraseVacia(despues) : pareceMarcador(despues)) continue;
    resultado = escribirCampo(resultado, campo, posicion, despues);
    // Si Hugo reescribe el mismo campo dos veces, cuenta el último texto.
    const previo = cambios.findIndex((c) => c.campo === campo && c.indice === posicion);
    if (previo === -1) cambios.push({ campo, indice: posicion, antes, despues });
    else cambios[previo] = { ...cambios[previo], despues };
  }
  return { perfil: resultado, cambios };
}

/**
 * Instrucción para el ideador cuando un cambio de redacción no se puede
 * aplicar en el sitio (la idea ya está aprobada): pide la nueva versión con
 * esos textos tal cual.
 */
export function ajusteDesdeCambios(pedidos: CambioPedido[]): string {
  const lineas = pedidos.map((c) => `- ${etiquetaCambio(c.campo, c.indice)}: «${c.texto.trim()}»`);
  return `Cambia la redacción de estos campos del perfil y usa los textos tal cual. Ajusta solo lo que el cambio arrastra y deja el resto de la idea igual.\n${lineas.join("\n")}`;
}

/**
 * Devuelve a su texto anterior los campos de una edición de Hugo. Solo toca
 * los que siguen como Hugo los dejó: si un campo se volvió a cambiar después,
 * se queda con el cambio más reciente.
 */
export function revertirEdicion(perfil: PerfilIdea, cambios: CambioPerfil[]): { perfil: PerfilIdea; revertidos: CambioPerfil[] } {
  let resultado = perfil;
  const revertidos: CambioPerfil[] = [];
  for (const cambio of cambios) {
    if (!esCampoEditable(cambio.campo)) continue;
    const posicion = CAMPOS_EDITABLES[cambio.campo].lista ? cambio.indice : null;
    if (leerCampo(resultado, cambio.campo, posicion) !== cambio.despues) continue;
    resultado = escribirCampo(resultado, cambio.campo, posicion, cambio.antes);
    revertidos.push(cambio);
  }
  return { perfil: resultado, revertidos };
}

/**
 * Los campos que Hugo cambió en la ficha desde el hilo y nadie deshizo, como
 * etiquetas y sin repetir. El validador revisó el perfil antes de esos cambios.
 */
export function camposEditados(conversacion: MensajeIdea[]): string[] {
  const etiquetas = conversacion.flatMap((m) =>
    m.de === "hugo" && !m.deshecha ? (m.edicion ?? []).map((c) => etiquetaCambio(c.campo, c.indice)) : [],
  );
  return [...new Set(etiquetas)];
}

/** "Problema central", "Problema central y Causa 2", "Nombre, Resumen y Causa 2". */
export function enumerar(partes: string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
}
