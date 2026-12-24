"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import type { PromptBarFuente } from "@/components/ui/prompt-bar";
import { ACEPTA_DOCUMENTOS } from "@/features/expediente/domain/archivos-admitidos";
import { esDeSistema } from "@/features/expediente/domain/archivos-ignorados";
import { empaquetarCapas } from "./empaquetar-capas";
import { subirAlExpediente } from "./subir-al-expediente";

/** La opción del + del compositor que abre el selector de archivos. */
export const FUENTE_ADJUNTAR: PromptBarFuente = {
  key: "adjuntar-expediente",
  name: "Adjuntar al expediente",
  description: "Logos, fotos o documentos que Hugo puede usar",
  icon: Paperclip,
  attach: true,
};

/** El mensaje con la lista de lo que se adjuntó, para que Hugo sepa qué usar. */
export function conAdjuntos(texto: string, adjuntos: readonly string[]): string {
  if (adjuntos.length === 0) return texto;
  const lista = `Adjunté al expediente: ${adjuntos.join(", ")}.`;
  return texto.trim() ? `${texto.trim()}\n\n${lista}` : lista;
}

/**
 * Sube al expediente los archivos que se eligen desde el compositor de Hugo.
 * `adjuntar` abre el selector y devuelve los nombres con que quedaron en el
 * expediente, para que el compositor los muestre y el mensaje los nombre. Lo
 * que ya estaba se nombra igual, con el nombre que tiene en el expediente.
 */
export function useAdjuntarAlExpediente(proyectoId: string, alFallar: (mensaje: string) => void) {
  const entradaRef = useRef<HTMLInputElement>(null);
  const resolver = useRef<((nombres: string[] | null) => void) | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);

  const terminar = (nombres: string[] | null) => {
    resolver.current?.(nombres);
    resolver.current = null;
  };

  const elegidos = async (seleccion: File[]) => {
    const nombres: string[] = [];
    const { archivos, fallos } = await empaquetarCapas(seleccion);
    for (const [i, archivo] of archivos.entries()) {
      setSubiendo(archivos.length > 1 ? `Subiendo ${i + 1} de ${archivos.length}: ${archivo.name}` : `Subiendo ${archivo.name}`);
      try {
        const subida = await subirAlExpediente(proyectoId, archivo);
        nombres.push(subida.estado === "duplicado" ? subida.de : subida.nombre);
      } catch (e) {
        fallos.push(`${archivo.name}: ${e instanceof Error ? e.message : "error desconocido"}`);
      }
    }
    setSubiendo(null);
    if (fallos.length) alFallar(`No se pudo adjuntar ${fallos.join(". ")}`);
    terminar(nombres.length ? nombres : null);
  };

  // Cerrar el selector sin elegir avisa con el evento cancel, que React todavía no expone en los input.
  useEffect(() => {
    const el = entradaRef.current;
    if (!el) return;
    const cancelar = () => terminar(null);
    el.addEventListener("cancel", cancelar);
    return () => el.removeEventListener("cancel", cancelar);
  }, []);

  const entrada = (
    <input
      ref={entradaRef}
      type="file"
      multiple
      hidden
      accept={ACEPTA_DOCUMENTOS}
      onChange={(e) => {
        const archivos = Array.from(e.target.files ?? []).filter((a) => !esDeSistema(a.name));
        e.target.value = "";
        if (archivos.length === 0) return terminar(null);
        void elegidos(archivos);
      }}
    />
  );

  const adjuntar = () => {
    if (subiendo) return null;
    terminar(null);
    return new Promise<string[] | null>((ok) => {
      resolver.current = ok;
      entradaRef.current?.click();
    });
  };

  return { entrada, adjuntar, subiendo };
}
