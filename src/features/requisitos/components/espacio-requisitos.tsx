"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

/** De qué panel salió la selección: el otro es el que se desplaza hasta ella. */
export type Seleccion = { codigo: string; origen: "lista" | "visor" };

type ContextoFuente = {
  seleccion: Seleccion | null;
  seleccionar: (seleccion: Seleccion) => void;
  /** Numeral de la lista de la ART de cada código, o null si no figura en ella. */
  numerales: Record<string, string | null>;
};

const Contexto = createContext<ContextoFuente | null>(null);

/** El requisito elegido y su numeral. Null fuera de la pantalla de requisitos. */
export function useFuente() {
  return useContext(Contexto);
}

/**
 * Dos paneles: la lista de requisitos y el documento de la ART de donde
 * salen. Elegir un requisito lleva el visor a su numeral, y elegir un código
 * en el visor lleva la lista al requisito.
 */
export function EspacioRequisitos({
  numerales,
  lista,
  visor,
}: {
  numerales: Record<string, string | null>;
  lista: ReactNode;
  visor: ReactNode;
}) {
  const [seleccion, seleccionar] = useState<Seleccion | null>(null);

  return (
    <Contexto value={{ seleccion, seleccionar, numerales }}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">{lista}</div>
        <div className="min-w-0 lg:sticky lg:top-0">{visor}</div>
      </div>
    </Contexto>
  );
}
