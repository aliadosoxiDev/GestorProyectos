"use client";

import { CheckIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { MarkdownIA } from "@/components/markdown-ia";
import { OrbeHugo } from "@/components/orbe-hugo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { LineaInversion } from "@/db/schema";
import { aprenderDeDocumento, aprobarPropuesta, descartarPropuesta } from "../actions";
import { MAX_CARACTERES_CRITERIOS } from "../schemas";

/**
 * Lo que Hugo propone después de leer un proyecto: qué cambió y los criterios
 * completos, que quien administra puede corregir antes de aprobar.
 */
export function PropuestaPendiente({
  propuesta,
  linea,
  admin,
  desactualizada,
}: {
  propuesta: { id: string; documento: string; tituloDocumento: string; resumen: string | null; contenido: string };
  linea: LineaInversion;
  admin: boolean;
  /** Los criterios cambiaron después de la propuesta: ya no se puede aprobar. */
  desactualizada: boolean;
}) {
  const [texto, setTexto] = useState(propuesta.contenido);
  const [verCompleta, setVerCompleta] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const ejecutar = (accion: () => Promise<{ ok: true } | { error: string }>) =>
    iniciar(async () => {
      setError(null);
      try {
        const r = await accion();
        if ("error" in r) setError(r.error);
      } catch {
        setError("No se pudo completar. Inténtalo de nuevo.");
      }
    });

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-[#121824]">
      <div className="flex items-start gap-3">
        <OrbeHugo animado={false} className="mt-0.5 size-6 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-slate-900 dark:text-slate-100">Propuesta por revisar</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">Hugo la sacó de {propuesta.tituloDocumento}.</p>
        </div>
      </div>

      {propuesta.resumen && (
        <div className="rounded-xl bg-slate-50 px-4 py-3 dark:bg-white/5">
          <MarkdownIA mode="static" className="text-sm">
            {propuesta.resumen}
          </MarkdownIA>
        </div>
      )}

      {desactualizada && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-400/20">
          Los criterios cambiaron después de esta propuesta, así que aprobarla pisaría esos cambios. Pídele a Hugo que vuelva a
          leer el proyecto sobre los criterios de ahora.
        </p>
      )}

      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setVerCompleta((v) => !v)}
          className="cursor-pointer text-sm font-medium text-azul-claro-marca hover:underline"
        >
          {verCompleta ? "Ocultar los criterios propuestos" : admin && !desactualizada ? "Ver y corregir los criterios propuestos" : "Ver los criterios propuestos"}
        </button>
        {verCompleta &&
          (admin && !desactualizada ? (
            <Textarea
              value={texto}
              maxLength={MAX_CARACTERES_CRITERIOS}
              onChange={(e) => setTexto(e.target.value)}
              className="min-h-[28rem] font-mono text-[13px] leading-relaxed"
              aria-label="Criterios propuestos"
            />
          ) : (
            <MarkdownIA mode="static" className="text-sm">
              {propuesta.contenido}
            </MarkdownIA>
          ))}
      </div>

      {admin && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error && <p className="mr-auto text-sm text-destructive">{error}</p>}
          <Button variant="ghost" disabled={pendiente} onClick={() => ejecutar(() => descartarPropuesta(propuesta.id))}>
            <XIcon />
            Descartar
          </Button>
          {desactualizada ? (
            <Button disabled={pendiente} onClick={() => ejecutar(() => aprenderDeDocumento({ documento: propuesta.documento, linea }))}>
              <RotateCcwIcon />
              Volver a leer
            </Button>
          ) : (
            <Button disabled={pendiente} onClick={() => ejecutar(() => aprobarPropuesta({ id: propuesta.id, contenido: texto }))}>
              <CheckIcon />
              {pendiente ? "Aprobando" : "Aprobar"}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
