"use client";

import { Streamdown } from "streamdown";

/**
 * Markdown que escribe el agente (negritas, listas). El modelo separa líneas con un
 * solo salto, como en una carta, y Markdown las uniría: se vuelven saltos duros.
 */
export function TextoIA({ texto, className }: { texto: string; className?: string }) {
  return (
    <Streamdown mode="static" className={className}>
      {texto.replace(/([^\n])\n(?!\n)/g, "$1  \n")}
    </Streamdown>
  );
}
