"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Estado del panel de Hugo que le importa a los hilos que lleva adentro:
 * si está en pantalla completa para acomodarse en una columna centrada.
 */
const PanelHugo = createContext<{ pantallaCompleta: boolean } | undefined>(undefined);

export function ProveedorCabeceraHugo({
  pantallaCompleta,
  children,
}: {
  pantallaCompleta: boolean;
  children: ReactNode;
}) {
  return <PanelHugo.Provider value={{ pantallaCompleta }}>{children}</PanelHugo.Provider>;
}

/** El panel de Hugo ocupa toda la pantalla: el hilo se acomoda en una columna centrada. */
export function usePantallaCompletaHugo() {
  return useContext(PanelHugo)?.pantallaCompleta ?? false;
}
