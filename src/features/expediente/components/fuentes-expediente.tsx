"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { fuentesCitadas } from "../domain/citas-expediente";
import type { DocumentoVisor } from "../types";
import { VisorDocumentoModal } from "./visor-documento-modal";

/** Un documento del expediente que se puede abrir desde una respuesta de Hugo. */
export type FuenteExpediente = DocumentoVisor & { deHugo?: boolean };

const ContextoFuentes = createContext<{ documentos: FuenteExpediente[]; abrir: (id: string) => void } | null>(null);

/** Los documentos que las respuestas de Hugo pueden citar, con un solo visor para todos los mensajes. */
export function FuentesExpedienteProvider({ proyectoId, documentos, children }: {
  proyectoId: string; documentos: FuenteExpediente[]; children: ReactNode;
}) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const abrir = useCallback((id: string) => setAbierto(id), []);
  const valor = useMemo(() => ({ documentos, abrir }), [documentos, abrir]);
  const indice = documentos.findIndex((d) => d.id === abierto);
  return (
    <ContextoFuentes.Provider value={valor}>
      {children}
      <VisorDocumentoModal
        proyectoId={proyectoId}
        documentos={documentos}
        indice={indice < 0 ? null : indice}
        onIndiceChange={(i) => setAbierto(i === null ? null : (documentos[i]?.id ?? null))}
      />
    </ContextoFuentes.Provider>
  );
}

const SIN_DOCUMENTOS: FuenteExpediente[] = [];

/** Los documentos del expediente, para señalar uno al escribirle a Hugo. */
export const useDocumentosDelExpediente = () => useContext(ContextoFuentes)?.documentos ?? SIN_DOCUMENTOS;

/** Archivos que se ven sin desplegar. */
const MAX_VISIBLES = 3;

/** Al pie de una respuesta, los archivos del expediente que cita. Cada uno abre el visor. */
export function FuentesExpediente({ texto }: { texto: string }) {
  const contexto = useContext(ContextoFuentes);
  const documentos = contexto?.documentos;
  const citados = useMemo(() => (documentos ? fuentesCitadas(texto, documentos) : []), [texto, documentos]);
  const [todos, setTodos] = useState(false);
  if (!contexto || !citados.length) return null;
  // Uno solo de más se muestra: el botón ocuparía lo mismo.
  const visibles = todos || citados.length <= MAX_VISIBLES + 1 ? citados : citados.slice(0, MAX_VISIBLES);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
      <span>Archivos citados</span>
      {visibles.map((d) => (
        <button
          key={d.id}
          type="button"
          onClick={() => contexto.abrir(d.id)}
          title={d.nombre}
          className="inline-flex max-w-full cursor-pointer items-center gap-1 text-slate-600 underline-offset-2 hover:text-blue-700 hover:underline dark:text-slate-300 dark:hover:text-blue-300"
        >
          <IconoDocumento nombre={d.nombre} className="size-3.5 shrink-0" />
          <span className="max-w-96 min-w-0 truncate">{d.nombre}</span>
          {d.deHugo && <span className="shrink-0 text-slate-500 dark:text-slate-400">(escrito por Hugo)</span>}
        </button>
      ))}
      {visibles.length < citados.length && (
        <button type="button" onClick={() => setTodos(true)} className="cursor-pointer font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300">
          Ver {citados.length - visibles.length} más
        </button>
      )}
    </div>
  );
}
