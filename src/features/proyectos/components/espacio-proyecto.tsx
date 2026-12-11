"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { OrbeHugo } from "@/components/orbe-hugo";
import { cn } from "@/lib/utils";

export type ModoPanelHugo = "agente" | "chat";

type ReceptorAjustes = (texto?: string) => void;

type ValorEspacioProyecto = {
  colapsado: boolean;
  setColapsado: (v: boolean) => void;
  modoPanel: ModoPanelHugo;
  setModoPanel: (modo: ModoPanelHugo) => void;
  registrarReceptorAjustes: (receptor: ReceptorAjustes | null) => void;
  enviarAAjustes: (texto?: string) => void;
  abrirPanelHugo: (modo?: ModoPanelHugo) => void;
};

const ContextoEspacioProyecto = createContext<ValorEspacioProyecto | null>(null);

/**
 * Conecta el documento de la izquierda con el panel único de Hugo a la derecha:
 * permite alternar entre el agente de la etapa y el chat de consultas, desplegarlo
 * desde acciones del artefacto y enviar observaciones o indicaciones al cajón
 * de ajustes de la etapa.
 */
export function EspacioProyectoProvider({
  modoInicial = "agente",
  children,
}: {
  modoInicial?: ModoPanelHugo;
  children: ReactNode;
}) {
  const [colapsado, setColapsado] = useState(false);
  const [modoPanel, setModoPanel] = useState<ModoPanelHugo>(modoInicial);
  const receptorRef = useRef<ReceptorAjustes | null>(null);

  const registrarReceptorAjustes = useCallback((receptor: ReceptorAjustes | null) => {
    receptorRef.current = receptor;
  }, []);

  const abrirPanelHugo = useCallback((modo: ModoPanelHugo = "agente") => {
    setColapsado(false);
    setModoPanel(modo);
    requestAnimationFrame(() => {
      document.getElementById("panel-hugo")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  const enviarAAjustes = useCallback((texto?: string) => {
    setColapsado(false);
    setModoPanel("agente");
    requestAnimationFrame(() => {
      receptorRef.current?.(texto);
      document.getElementById("panel-hugo")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  return (
    <ContextoEspacioProyecto.Provider
      value={{
        colapsado,
        setColapsado,
        modoPanel,
        setModoPanel,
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

/** Enlace en el artefacto izquierdo para enfocar o desplegar el panel derecho de Hugo. */
export function BotonAbrirHugo({
  etiqueta = "Ir al agente de etapa",
  modo = "agente",
  variante = "secundario",
  conOrbe = false,
}: {
  etiqueta?: string;
  modo?: ModoPanelHugo;
  variante?: "marca" | "secundario";
  conOrbe?: boolean;
}) {
  const espacio = useEspacioProyecto();
  if (!espacio) return null;
  return (
    <button
      type="button"
      onClick={() => espacio.abrirPanelHugo(modo)}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold transition-all",
        variante === "marca"
          ? "boton-marca px-4 py-2 hover:opacity-90"
          : "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10",
      )}
    >
      {conOrbe && <OrbeHugo animado={false} className="size-3.5" />}
      {etiqueta}
    </button>
  );
}
