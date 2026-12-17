"use client";

import { PencilLineIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { LineaInversion } from "@/db/schema";
import { editarCriterios } from "../actions";
import { MAX_CARACTERES_CRITERIOS } from "../schemas";
import { SECCIONES_CRITERIOS } from "../domain/secciones";

/** Plantilla para escribir los criterios de una línea que todavía no tiene. */
const PLANTILLA = SECCIONES_CRITERIOS.map((s) => `## ${s.titulo}\n\n- `).join("\n\n");

/** Los criterios vigentes de una línea. Quien administra los puede corregir o escribir desde cero. */
export function EditorCriterios({
  linea,
  revision,
  contenido,
  admin,
}: {
  linea: LineaInversion;
  /** 0 si la línea todavía no tiene criterios. */
  revision: number;
  contenido: string | null;
  admin: boolean;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(contenido ?? PLANTILLA);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const guardar = () =>
    iniciar(async () => {
      setError(null);
      try {
        const r = await editarCriterios({ linea, revision, contenido: texto });
        if ("error" in r) return setError(r.error);
        setEditando(false);
      } catch {
        setError("No se pudieron guardar los criterios. Revisa que no estén vacíos e inténtalo de nuevo.");
      }
    });

  if (editando) {
    return (
      <div className="space-y-3">
        <Textarea
          value={texto}
          maxLength={MAX_CARACTERES_CRITERIOS}
          onChange={(e) => setTexto(e.target.value)}
          className="min-h-[28rem] font-mono text-[13px] leading-relaxed"
          aria-label="Criterios de la línea"
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error && <p className="mr-auto text-sm text-destructive">{error}</p>}
          <Button
            variant="ghost"
            disabled={pendiente}
            onClick={() => {
              setTexto(contenido ?? PLANTILLA);
              setEditando(false);
            }}
          >
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={pendiente}>
            {pendiente ? "Guardando" : "Guardar"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {contenido ? (
        <MarkdownIA mode="static" className="text-sm">
          {contenido}
        </MarkdownIA>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Esta línea todavía no tiene criterios. Abre un proyecto aprobado en la Biblioteca y pídele a Hugo que aprenda de él.
        </p>
      )}
      {admin && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setEditando(true)}>
            <PencilLineIcon />
            {contenido ? "Editar" : "Escribir a mano"}
          </Button>
        </div>
      )}
    </div>
  );
}
