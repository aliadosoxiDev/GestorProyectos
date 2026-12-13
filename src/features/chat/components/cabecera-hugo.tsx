"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Lo que el panel de Hugo le cuenta al agente de etapa que lleva adentro: el
 * hueco de la cabecera para sus controles (el selector de hilos), como el
 * historial y la conversación nueva de Consultas, y si está en pantalla
 * completa. `ranura` es `null` mientras la cabecera no se ha montado.
 */
const PanelHugo = createContext<{ ranura: HTMLElement | null; pantallaCompleta: boolean } | undefined>(undefined);

export function ProveedorCabeceraHugo({
  ranura,
  pantallaCompleta,
  children,
}: {
  ranura: HTMLElement | null;
  pantallaCompleta: boolean;
  children: ReactNode;
}) {
  return <PanelHugo.Provider value={{ ranura, pantallaCompleta }}>{children}</PanelHugo.Provider>;
}

/**
 * Pinta `children` en la cabecera del panel de Hugo. Fuera del panel no hay
 * cabecera y se usa `enLinea` en su lugar.
 */
export function EnCabeceraHugo({ children, enLinea }: { children: ReactNode; enLinea: ReactNode }) {
  const contexto = useContext(PanelHugo);
  if (!contexto) return enLinea;
  return contexto.ranura ? createPortal(children, contexto.ranura) : null;
}

/** El panel de Hugo ocupa toda la pantalla: el agente se acomoda como Consultas. */
export function usePantallaCompletaHugo() {
  return useContext(PanelHugo)?.pantallaCompleta ?? false;
}
