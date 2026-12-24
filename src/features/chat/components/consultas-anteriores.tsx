"use client";

import { ArrowLeftIcon, LockIcon } from "lucide-react";
import { useState } from "react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { MARGEN_HILO } from "@/features/conversaciones/components/piezas-hilo";
import { cn } from "@/lib/utils";
import { abrirConversacion } from "../actions";
import { MENSAJE_FALLIDO } from "../pasos";
import { textoDe } from "../texto-mensaje";
import type { ConversacionInicial } from "../types";
import { HistorialChat } from "./historial-chat";

const SIN_CURSO: ReadonlySet<string> = new Set();

/**
 * Las consultas que la persona le hizo a Hugo en el proyecto cuando había un
 * chat de Consultas aparte de los hilos. Son privadas y quedan de solo
 * lectura: para seguir, se le escribe a Hugo en un hilo del proyecto.
 */
export function ConsultasAnteriores({ proyectoId, pantallaCompleta }: { proyectoId: string; pantallaCompleta: boolean }) {
  const [abierta, setAbierta] = useState<ConversacionInicial | null>(null);

  if (!abierta) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <p className="flex items-start gap-x-1.5 border-b border-slate-100 px-4 py-2.5 text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
          <LockIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
          <span>Tus consultas anteriores en este proyecto. Solo tú las ves y quedan de solo lectura. Para seguir, escríbele a Hugo en un chat.</span>
        </p>
        <HistorialChat
          proyectoId={proyectoId}
          activaId=""
          enCurso={SIN_CURSO}
          pantallaCompleta={pantallaCompleta}
          onAbrir={async (id) => setAbierta(await abrirConversacion(proyectoId, id))}
          onBorrada={() => {}}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-x-2 border-b border-slate-100 px-3 py-1.5 dark:border-white/10">
        <button
          type="button"
          onClick={() => setAbierta(null)}
          className="inline-flex cursor-pointer items-center gap-x-1 rounded-lg px-1.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden />
          Consultas anteriores
        </button>
        <span className="ml-auto text-[11px] text-slate-400 dark:text-slate-500">Solo lectura</span>
      </div>
      <div className={cn("scroll-sutil min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-4", MARGEN_HILO)}>
        <div className={cn("mx-auto w-full max-w-4xl min-w-0 space-y-4 wrap-anywhere", pantallaCompleta && "space-y-6 py-4")}>
          {abierta.mensajes.map((m) => {
            const texto = textoDe(m);
            if (m.role === "user") {
              return (
                <div key={m.id} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl bg-slate-100 px-3.5 py-2 text-sm whitespace-pre-wrap text-slate-900 dark:bg-white/10 dark:text-slate-100">
                    {texto}
                  </p>
                </div>
              );
            }
            return (
              <div key={m.id} className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {texto ? <MarkdownIA>{texto}</MarkdownIA> : <p className="text-slate-500 dark:text-slate-400">{MENSAJE_FALLIDO}</p>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
