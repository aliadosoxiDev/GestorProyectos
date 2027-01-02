"use client";

import { useState, useTransition } from "react";
import { Check, FolderInput, Loader2 } from "lucide-react";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { pasarAdjuntoAlExpediente } from "../actions";
import type { AdjuntoDelMensaje } from "../domain/adjuntos";

/** Los archivos que el equipo mostró con un mensaje, con el botón para volverlos un soporte del proyecto. */
export function AdjuntosDelMensaje({ proyectoId, adjuntos, cerrado }: { proyectoId: string; adjuntos: readonly AdjuntoDelMensaje[]; cerrado: boolean }) {
  return (
    <ul className="flex flex-col items-end gap-1">
      {adjuntos.map((a) => (
        <Adjunto key={a.id} proyectoId={proyectoId} adjunto={a} cerrado={cerrado} />
      ))}
    </ul>
  );
}

function Adjunto({ proyectoId, adjunto, cerrado }: { proyectoId: string; adjunto: AdjuntoDelMensaje; cerrado: boolean }) {
  const [pasando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const pasar = () => {
    setError(null);
    iniciar(async () => {
      try {
        const resultado = await pasarAdjuntoAlExpediente({ proyectoId, adjuntoId: adjunto.id });
        if (resultado) setError(resultado.error);
      } catch {
        setError("No se pudo pasar al expediente. Intenta de nuevo.");
      }
    });
  };
  return (
    <li className="flex max-w-full flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
      <a
        href={`/api/proyectos/${proyectoId}/adjuntos/${adjunto.id}`}
        title={`Descargar ${adjunto.nombre}`}
        className="inline-flex min-w-0 items-center gap-1.5 text-slate-700 underline-offset-2 hover:text-blue-700 hover:underline dark:text-slate-200 dark:hover:text-blue-300"
      >
        <IconoDocumento nombre={adjunto.nombre} className="size-3.5 shrink-0" />
        <span className="max-w-64 truncate">{adjunto.nombre}</span>
      </a>
      {adjunto.enExpediente ? (
        <span className="inline-flex items-center gap-1" title={adjunto.enExpediente}>
          <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
          En el expediente
        </span>
      ) : (
        !cerrado && (
          <button
            type="button"
            onClick={pasar}
            disabled={pasando}
            className="inline-flex cursor-pointer items-center gap-1 font-medium transition-colors hover:text-blue-700 disabled:cursor-default disabled:opacity-60 dark:hover:text-blue-300"
          >
            {pasando ? <Loader2 size={12} className="animate-spin" /> : <FolderInput size={12} />}
            {pasando ? "Pasando al expediente…" : "Pasar al expediente"}
          </button>
        )
      )}
      {error && (
        <span role="alert" className="basis-full text-right text-red-700 dark:text-red-300">
          {error}
        </span>
      )}
    </li>
  );
}
