"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText, FileType2, Loader2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FiltroRequisitos } from "../domain/filtro-requisitos";

const FORMATOS = [
  { id: "xlsx", etiqueta: "Excel", icono: FileSpreadsheet },
  { id: "pdf", etiqueta: "PDF", icono: FileText },
  { id: "docx", etiqueta: "Word", icono: FileType2 },
] as const;

type Formato = (typeof FORMATOS)[number]["id"];

/** Nombre del archivo que manda el servidor en `filename*`, o uno genérico. */
function nombreDe(respuesta: Response, formato: Formato) {
  const codificado = /filename\*=UTF-8''([^;]+)/.exec(respuesta.headers.get("Content-Disposition") ?? "")?.[1];
  return codificado ? decodeURIComponent(codificado) : `Detalle por requisito.${formato}`;
}

/**
 * Descarga del detalle por requisito con el filtro que se está viendo. El PDF
 * y el Word se compilan en el servidor y pueden tardar unos segundos: el botón
 * lo muestra mientras tanto.
 */
export function DescargarDetalle({ proyectoId, filtro, deshabilitado }: { proyectoId: string; filtro: FiltroRequisitos; deshabilitado?: boolean }) {
  const [preparando, setPreparando] = useState<Formato | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function descargar(formato: Formato) {
    setPreparando(formato);
    setError(null);
    try {
      const parametros = new URLSearchParams({ formato, filtro });
      const respuesta = await fetch(`/api/proyectos/${proyectoId}/evaluacion/detalle?${parametros}`);
      if (!respuesta.ok) throw new Error((await respuesta.text()) || "No se pudo generar el archivo.");
      const url = URL.createObjectURL(await respuesta.blob());
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = nombreDe(respuesta, formato);
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el archivo.");
    } finally {
      setPreparando(null);
    }
  }

  const etiqueta = preparando ? `Preparando ${FORMATOS.find((f) => f.id === preparando)?.etiqueta}` : "Descargar";

  return (
    <div className="flex items-center gap-2">
      {error && (
        <span role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {error}
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={deshabilitado || preparando !== null}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-default disabled:opacity-60 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          {preparando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          {etiqueta}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-36">
          {FORMATOS.map(({ id, etiqueta, icono: Icono }) => (
            <DropdownMenuItem key={id} onClick={() => descargar(id)}>
              <Icono />
              {etiqueta}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
