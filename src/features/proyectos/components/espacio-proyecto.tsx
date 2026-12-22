"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import type { ArchivoVistaPrevia } from "@/components/hugo/vista-previa-hugo";
import { cn } from "@/lib/utils";
import type { PantallaProyecto } from "../pantalla";

type ReceptorAjustes = (texto?: string) => void;

/** Qué se ve en pantallas angostas, donde no caben los dos. */
export type VistaProyecto = "hugo" | "escritorio";

type ValorEspacioProyecto = {
  vista: VistaProyecto;
  setVista: (v: VistaProyecto) => void;
  colapsado: boolean;
  setColapsado: (v: boolean) => void;
  /** Hugo ocupa toda la pantalla y tapa el escritorio. */
  pantallaCompleta: boolean;
  setPantallaCompleta: (v: boolean) => void;
  /** El documento de Hugo abierto: sobre la carpeta, o al lado del hilo en pantalla completa. */
  documento: ArchivoVistaPrevia | null;
  abrirDocumento: (archivo: ArchivoVistaPrevia) => void;
  cerrarDocumento: () => void;
  /** Deja a la vista la carpeta abierta: sin documento encima ni Hugo en pantalla completa. */
  mostrarEscritorio: () => void;
  /** Cuenta las veces que el artefacto llamó a Hugo: el panel vuelve a los hilos. */
  llamado: number;
  registrarReceptorAjustes: (receptor: ReceptorAjustes | null) => void;
  enviarAAjustes: (texto?: string) => void;
  abrirPanelHugo: () => void;
};

const ContextoEspacioProyecto = createContext<ValorEspacioProyecto | null>(null);

/**
 * Conecta el escritorio con el panel único de Hugo: permite desplegarlo desde
 * acciones de una carpeta y dejar un pedido escrito en el compositor del hilo
 * abierto. En pantallas angostas también decide cuál de los dos se ve: abrir
 * una carpeta o un documento muestra el escritorio y llamar a Hugo muestra el hilo.
 */
export function EspacioProyectoProvider({ children }: { children: ReactNode }) {
  const [colapsado, setColapsado] = useState(false);
  const [llamado, setLlamado] = useState(0);
  const [vista, setVista] = useState<VistaProyecto>("hugo");
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [documento, setDocumento] = useState<ArchivoVistaPrevia | null>(null);
  const ruta = usePathname();
  const [rutaPrevia, setRutaPrevia] = useState(ruta);
  if (rutaPrevia !== ruta) {
    setRutaPrevia(ruta);
    setVista("escritorio");
    setDocumento(null);
  }
  const receptorRef = useRef<ReceptorAjustes | null>(null);

  const registrarReceptorAjustes = useCallback((receptor: ReceptorAjustes | null) => {
    receptorRef.current = receptor;
  }, []);

  const abrirPanelHugo = useCallback(() => {
    setColapsado(false);
    setVista("hugo");
    setLlamado((n) => n + 1);
  }, []);

  const abrirDocumento = useCallback((archivo: ArchivoVistaPrevia) => {
    setDocumento(archivo);
    setVista("escritorio");
  }, []);

  const cerrarDocumento = useCallback(() => setDocumento(null), []);

  const mostrarEscritorio = useCallback(() => {
    setDocumento(null);
    setPantallaCompleta(false);
    setVista("escritorio");
  }, []);

  const enviarAAjustes = useCallback((texto?: string) => {
    setColapsado(false);
    setVista("hugo");
    setLlamado((n) => n + 1);
    requestAnimationFrame(() => {
      receptorRef.current?.(texto);
    });
  }, []);

  return (
    <ContextoEspacioProyecto.Provider
      value={{
        vista,
        setVista,
        colapsado,
        setColapsado,
        pantallaCompleta,
        setPantallaCompleta,
        documento,
        abrirDocumento,
        cerrarDocumento,
        mostrarEscritorio,
        llamado,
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

/** Lo que la persona tiene abierto, para mandarlo con su mensaje: Hugo entiende así "corrige esto". */
export function usePantallaProyecto(): PantallaProyecto {
  const espacio = useContext(ContextoEspacioProyecto);
  const ruta = usePathname();
  return {
    // En pantalla completa Hugo tapa el escritorio: la carpeta de atrás no es de lo que se habla.
    ruta: espacio?.pantallaCompleta ? null : ruta,
    documento: espacio?.documento?.urlDescarga.split("/").at(-1) ?? null,
  };
}

/** Enlace en una carpeta para enfocar o desplegar el panel de Hugo. */
export function BotonAbrirHugo({
  etiqueta = "Ir a Hugo",
  variante = "secundario",
  conOrbe = false,
}: {
  etiqueta?: string;
  variante?: "marca" | "secundario";
  conOrbe?: boolean;
}) {
  const espacio = useEspacioProyecto();
  if (!espacio) return null;
  return (
    <button
      type="button"
      onClick={() => espacio.abrirPanelHugo()}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold transition-all",
        variante === "marca"
          ? "boton-marca px-4 py-2 hover:opacity-90"
          : "rounded-full border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10",
      )}
    >
      {conOrbe && <OrbeHugo className="size-3.5" />}
      {etiqueta}
    </button>
  );
}
