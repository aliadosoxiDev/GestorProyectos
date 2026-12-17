import { useEffect } from "react";
import { BookOpen, ExternalLink, FileText, Globe } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import type { EventoIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import type { FuenteResuelta } from "../domain/citas";
import { TARJETA_INTERNA } from "./estilos-perfil";

export function VistaEvidencia({
  fuentes,
  resaltada,
  onAbrirFuente,
  investigacion,
  busquedasWeb,
  documentosOmitidos,
  lectura,
}: {
  fuentes: FuenteResuelta[];
  resaltada: number | null;
  onAbrirFuente: (fuente: FuenteResuelta) => void;
  investigacion: string | null;
  busquedasWeb: number;
  documentosOmitidos: string[];
  lectura?: Extract<EventoIdea, { tipo: "lectura" }>;
}) {
  const reducir = useReducedMotion();
  const cobertura = lectura?.cobertura;
  type Grupo = [string, string[], boolean?];
  const detalle: Grupo[] = cobertura ? [
    ["Lectura completa", cobertura.completos],
    ["Lectura parcial", cobertura.parciales, true],
    ["Sin texto legible", cobertura.sinTexto, true],
    ["Copias de la biblioteca", cobertura.biblioteca],
    ["Duplicados", cobertura.copias.map((c) => `${c.nombre}, copia de ${c.original}`)],
  ] : [["Documentos leídos", lectura?.documentos ?? []]];
  detalle.push(["Omitidos por espacio", documentosOmitidos, true]);
  const grupos = detalle.filter(([, nombres]) => nombres.length > 0);

  useEffect(() => {
    if (!resaltada) return;
    document
      .getElementById(`fuente-perfil-${resaltada}`)
      ?.scrollIntoView({ block: "center", behavior: reducir ? "auto" : "smooth" });
  }, [resaltada, reducir]);

  return (
    <div className="space-y-4">
      {grupos.length > 0 && (
        <section className={cn(TARJETA_INTERNA, "p-4 text-sm")}>
          <h4 className="font-semibold">Cobertura del expediente</h4>
          <p className="mt-1 mb-3 text-xs text-slate-500 dark:text-slate-400">
            {cobertura
              ? "La lectura completa incluye el archivo o todo el texto extraído. La parcial incluye una selección. Abre cada grupo para ver los nombres."
              : "Esta versión no distingue entre lecturas completas y parciales."}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {grupos.map(([titulo, nombres, alerta]) => (
              <details key={titulo} className={cn("min-w-0 self-start rounded-lg border p-2.5",
                alerta ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200"
                  : "border-slate-200 dark:border-white/10")}>
                <summary className="cursor-pointer font-medium">{titulo} ({nombres.length})</summary>
                <ul className="mt-2 max-h-60 space-y-1.5 overflow-y-auto text-xs break-words">
                  {nombres.map((nombre, i) => <li key={i}>{nombre}</li>)}
                </ul>
              </details>
            ))}
          </div>
        </section>
      )}

      {fuentes.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Fuentes citadas en el perfil</h4>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {fuentes.map((f) => {
              const { destino } = f;
              const activa = resaltada === f.numero;
              const tituloVisible = destino.tipo === "web" ? f.titulo : (f.documento ?? f.titulo);

              return (
                <li
                  key={f.numero}
                  id={`fuente-perfil-${f.numero}`}
                  className={cn(
                    TARJETA_INTERNA,
                    "flex flex-col gap-1.5 p-3.5 text-sm transition-shadow",
                    activa && "ring-2 ring-blue-500/60 dark:ring-blue-400/60",
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-blue-50 text-[11px] font-semibold tabular-nums text-blue-700 ring-1 ring-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25">
                      {f.numero}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5">
                        {destino.tipo === "web" ? (
                          <Globe size={14} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        ) : destino.tipo === "biblioteca" ? (
                          <BookOpen size={14} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <FileText size={14} className="mt-0.5 shrink-0 text-slate-400" />
                        )}
                        {destino.tipo === "web" || destino.tipo === "biblioteca" ? (
                          <a
                            href={destino.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
                          >
                            <span className="break-words">{tituloVisible}</span>
                            <ExternalLink size={12} className="shrink-0" />
                          </a>
                        ) : destino.tipo === "expediente" ? (
                          <button
                            type="button"
                            onClick={() => onAbrirFuente(f)}
                            className="inline-flex cursor-pointer items-center gap-1 text-left font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-400"
                          >
                            <span className="break-words">{tituloVisible}</span>
                            <ExternalLink size={12} className="shrink-0" />
                          </button>
                        ) : (
                          <span className="font-medium text-slate-900 dark:text-slate-100">{tituloVisible}</span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{f.aporta}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {investigacion && (
        <div className={TARJETA_INTERNA}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5 dark:border-white/10">
            <h4 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <Globe size={14} className="text-slate-400" />
              Lo que Hugo encontró en internet
            </h4>
            {busquedasWeb > 0 && (
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-600 ring-1 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10">
                {busquedasWeb} {busquedasWeb === 1 ? "búsqueda" : "búsquedas"}
              </span>
            )}
          </div>
          <MarkdownIA mode="static" className="mt-3 text-sm">
            {investigacion}
          </MarkdownIA>
        </div>
      )}

      {fuentes.length === 0 && !investigacion && (
        <p className="text-sm text-slate-500 dark:text-slate-400">No se registraron fuentes externas en esta corrida.</p>
      )}
    </div>
  );
}
