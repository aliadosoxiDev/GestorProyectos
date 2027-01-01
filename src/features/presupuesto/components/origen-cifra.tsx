import { ExternalLink } from "lucide-react";
import type { FuenteCifra } from "@/db/schema";
import { cn } from "@/lib/utils";
import { ORIGENES } from "../domain/catalogo";

const COLOR: Record<FuenteCifra["origen"], string> = {
  expediente: "bg-emerald-500",
  equipo: "bg-blue-500",
  calculado: "bg-violet-500",
  estimado: "bg-amber-500",
  alcance: "bg-teal-500",
};

/** El texto que explica de dónde sale una cifra. */
export function textoOrigen(fuente: FuenteCifra | null): string {
  if (!fuente) return "Sin dato";
  if (fuente.claudePor && fuente.origen === "calculado") return "Criterio de Claude";
  const partes = [ORIGENES[fuente.origen], fuente.referencia, fuente.fecha].filter(Boolean);
  return partes.join(". ");
}

/** Punto de color con el origen de la cifra al pasar el cursor, y enlace si la fuente es una página. */
export function OrigenCifra({ fuente, className }: { fuente: FuenteCifra | null; className?: string }) {
  if (!fuente) return null;
  const url = fuente.referencia && /^https?:\/\//.test(fuente.referencia) ? fuente.referencia : null;
  return (
    <span className={cn("inline-flex items-center gap-1", className)} title={textoOrigen(fuente)}>
      <span className={cn("size-1.5 rounded-full", COLOR[fuente.origen])} aria-hidden="true" />
      <span className="sr-only">{textoOrigen(fuente)}</span>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200" aria-label="Abrir la fuente del precio">
          <ExternalLink size={11} />
        </a>
      )}
    </span>
  );
}

/** Leyenda de los colores de origen. */
export function LeyendaOrigen() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
      {(Object.keys(COLOR) as FuenteCifra["origen"][]).map((o) => (
        <span key={o} className="inline-flex items-center gap-1.5">
          <span className={cn("size-1.5 rounded-full", COLOR[o])} aria-hidden="true" />
          {ORIGENES[o]}
        </span>
      ))}
    </div>
  );
}
