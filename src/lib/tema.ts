export const TEMAS = ["claro", "sistema", "oscuro"] as const;

export type Tema = (typeof TEMAS)[number];
export type TemaResuelto = "claro" | "oscuro";

export const TEMA_POR_DEFECTO: Tema = "sistema";
export const CLAVE_TEMA = "tema";

export function esTema(valor: unknown): valor is Tema {
  return valor === "claro" || valor === "oscuro" || valor === "sistema";
}

export function resolverTema(tema: Tema, prefiereOscuro: boolean): TemaResuelto {
  if (tema === "oscuro") return "oscuro";
  if (tema === "claro") return "claro";
  return prefiereOscuro ? "oscuro" : "claro";
}

/**
 * Script inline que corre antes del primer pintado para evitar el destello del
 * tema claro cuando la persona eligió oscuro o sigue al sistema en oscuro.
 * Sin punto y coma en la cadena por `test/textos-visibles.test.ts`.
 */
export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem("${CLAVE_TEMA}")
var o=t==="oscuro"||(t!=="claro"&&window.matchMedia("(prefers-color-scheme: dark)").matches)
var r=document.documentElement
r.classList.toggle("dark",o)
r.style.colorScheme=o?"dark":"light"}catch(e){}})()`;
