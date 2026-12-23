"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { fuentesCitadas } from "@/features/proyectos/domain/citas-expediente";
import type { DocumentoVisor } from "@/features/proyectos/types";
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

/** Al pie de una respuesta, los archivos del expediente que cita. Cada uno abre el visor. */
export function FuentesExpediente({ texto }: { texto: string }) {
  const contexto = useContext(ContextoFuentes);
  const documentos = contexto?.documentos;
  const citados = useMemo(() => (documentos ? fuentesCitadas(texto, documentos) : []), [texto, documentos]);
  if (!contexto || !citados.length) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Archivos citados</p>
      <ul className="flex flex-wrap gap-1.5">
        {citados.map((d) => (
          <li key={d.id} className="max-w-full">
            <button
              type="button"
              onClick={() => contexto.abrir(d.id)}
              title={d.nombre}
              className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1 text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-white/20 dark:hover:bg-white/10"
            >
              <IconoDocumento nombre={d.nombre} className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">{d.nombre}</span>
              {d.deHugo && <span className="shrink-0 text-slate-500 dark:text-slate-400">Escrito por Hugo</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
