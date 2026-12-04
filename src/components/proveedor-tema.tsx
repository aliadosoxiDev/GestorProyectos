"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { CLAVE_TEMA, esTema, resolverTema, TEMA_POR_DEFECTO, type Tema, type TemaResuelto } from "@/lib/tema";

type ContextoTema = {
  tema: Tema;
  temaResuelto: TemaResuelto;
  cambiarTema: (tema: Tema) => void;
};

const Contexto = createContext<ContextoTema | null>(null);
const EVENTO_CAMBIO = "tema:cambio";
const CONSULTA_OSCURO = "(prefers-color-scheme: dark)";

function leerTemaGuardado(): Tema {
  try {
    const guardado = window.localStorage.getItem(CLAVE_TEMA);
    return esTema(guardado) ? guardado : TEMA_POR_DEFECTO;
  } catch {
    return TEMA_POR_DEFECTO;
  }
}

function suscribirTema(notificar: () => void) {
  const alStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === CLAVE_TEMA) notificar();
  };
  window.addEventListener("storage", alStorage);
  window.addEventListener(EVENTO_CAMBIO, notificar);
  return () => {
    window.removeEventListener("storage", alStorage);
    window.removeEventListener(EVENTO_CAMBIO, notificar);
  };
}

function leerPrefiereOscuro(): boolean {
  try {
    return window.matchMedia(CONSULTA_OSCURO).matches;
  } catch {
    return false;
  }
}

function suscribirPrefiereOscuro(notificar: () => void) {
  try {
    const media = window.matchMedia(CONSULTA_OSCURO);
    media.addEventListener("change", notificar);
    return () => media.removeEventListener("change", notificar);
  } catch {
    return () => {};
  }
}

function aplicarAlDocumento(resuelto: TemaResuelto) {
  const raiz = document.documentElement;
  const oscuro = resuelto === "oscuro";
  raiz.classList.toggle("dark", oscuro);
  raiz.style.colorScheme = oscuro ? "dark" : "light";
}

/** Mantiene el tema elegido (claro, oscuro o sistema) sincronizado con el DOM y otras pestañas. */
export function ProveedorTema({ children }: { children: ReactNode }) {
  const tema = useSyncExternalStore(suscribirTema, leerTemaGuardado, () => TEMA_POR_DEFECTO);
  const prefiereOscuro = useSyncExternalStore(suscribirPrefiereOscuro, leerPrefiereOscuro, () => false);
  const temaResuelto = resolverTema(tema, prefiereOscuro);

  useEffect(() => {
    aplicarAlDocumento(temaResuelto);
  }, [temaResuelto]);

  const cambiarTema = useCallback((nuevo: Tema) => {
    try {
      window.localStorage.setItem(CLAVE_TEMA, nuevo);
    } catch {
      // Modo privado o sin cuota: aplica igual durante la sesión actual.
    }
    aplicarAlDocumento(resolverTema(nuevo, leerPrefiereOscuro()));
    window.dispatchEvent(new Event(EVENTO_CAMBIO));
  }, []);

  return <Contexto value={{ tema, temaResuelto, cambiarTema }}>{children}</Contexto>;
}

export function useTema(): ContextoTema {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error("useTema debe usarse dentro de ProveedorTema.");
  return contexto;
}
