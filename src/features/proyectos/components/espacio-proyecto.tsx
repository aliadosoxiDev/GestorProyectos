"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type ReceptorAjustes = (texto?: string) => void;

type ValorEspacioProyecto = {
  colapsado: boolean;
  setColapsado: (v: boolean) => void;
  registrarReceptorAjustes: (receptor: ReceptorAjustes | null) => void;
  enviarAAjustes: (texto?: string) => void;
  abrirPanelHugo: () => void;
};

const ContextoEspacioProyecto = createContext<ValorEspacioProyecto | null>(null);

/**
 * Conecta el documento de la izquierda con el panel único de Hugo a la derecha:
 * permite desplegarlo desde acciones del artefacto y enviar observaciones o
 * vacíos directo al cajón de ajustes de la etapa.
 */
export function EspacioProyectoProvider({ children }: { children: ReactNode }) {
  const [colapsado, setColapsado] = useState(false);
  const receptorRef = useRef<ReceptorAjustes | null>(null);

  const registrarReceptorAjustes = useCallback((receptor: ReceptorAjustes | null) => {
    receptorRef.current = receptor;
  }, []);

  const abrirPanelHugo = useCallback(() => {
    setColapsado(false);
    requestAnimationFrame(() => {
      document.getElementById("panel-hugo")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  const enviarAAjustes = useCallback((texto?: string) => {
    setColapsado(false);
    receptorRef.current?.(texto);
    requestAnimationFrame(() => {
      document.getElementById("panel-hugo")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  return (
    <ContextoEspacioProyecto.Provider
      value={{
        colapsado,
        setColapsado,
        registrarReceptorAjustes,
        enviarAAjustes,
        abrirPanelHugo,
      }}
    >
      {children}
    </ContextoEspacioProyecto.Provider>
  );
}

export function useEspacioProyecto() {
  return useContext(ContextoEspacioProyecto);
}

/** Enlace sutil en el artefacto izquierdo para enfocar o desplegar el panel derecho de Hugo. */
export function BotonAbrirHugo({ etiqueta = "Ir al panel de Hugo" }: { etiqueta?: string }) {
  const espacio = useEspacioProyecto();
  if (!espacio) return null;
  return (
    <button
      type="button"
      onClick={espacio.abrirPanelHugo}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
    >
      {etiqueta}
    </button>
  );
}
