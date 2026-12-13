"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Hueco en la cabecera del panel de Hugo para los controles del agente de
 * etapa (el selector de hilos), como el historial y la conversación nueva de
 * Consultas. `null` mientras la cabecera no se ha montado.
 */
const RanuraCabecera = createContext<{ ranura: HTMLElement | null } | undefined>(undefined);

export function ProveedorCabeceraHugo({ ranura, children }: { ranura: HTMLElement | null; children: ReactNode }) {
  return <RanuraCabecera.Provider value={{ ranura }}>{children}</RanuraCabecera.Provider>;
}

/**
 * Pinta `children` en la cabecera del panel de Hugo. Fuera del panel no hay
 * cabecera y se usa `enLinea` en su lugar.
 */
export function EnCabeceraHugo({ children, enLinea }: { children: ReactNode; enLinea: ReactNode }) {
  const contexto = useContext(RanuraCabecera);
  if (!contexto) return enLinea;
  return contexto.ranura ? createPortal(children, contexto.ranura) : null;
}
