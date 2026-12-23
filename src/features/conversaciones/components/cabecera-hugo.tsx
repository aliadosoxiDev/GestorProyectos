"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Estado del panel de Hugo que le importa a los hilos que lleva adentro:
 * si está en pantalla completa para acomodarse en una columna centrada, y el
 * lugar de la cabecera donde ponen su selector de chats.
 */
const PanelHugo = createContext<{ pantallaCompleta: boolean; lugarSelector: HTMLElement | null } | undefined>(undefined);

export function ProveedorCabeceraHugo({
  pantallaCompleta,
  lugarSelector,
  children,
}: {
  pantallaCompleta: boolean;
  /** Null mientras estos hilos no son los que se ven: así la cabecera muestra un solo selector. */
  lugarSelector: HTMLElement | null;
  children: ReactNode;
}) {
  return <PanelHugo.Provider value={{ pantallaCompleta, lugarSelector }}>{children}</PanelHugo.Provider>;
}

/** Dónde pone el hilo su selector de chats, en la cabecera del panel. */
export function useLugarSelector() {
  return useContext(PanelHugo)?.lugarSelector ?? null;
}

/** El panel de Hugo ocupa toda la pantalla: el hilo se acomoda en una columna centrada. */
export function usePantallaCompletaHugo() {
  return useContext(PanelHugo)?.pantallaCompleta ?? false;
}
