import { useEffect } from "react";
import { BookOpen, ChevronDown, ExternalLink, FileText, Globe } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import type { EventoIdea } from "@/db/schema";
import { cn } from "@/lib/utils";
import type { DocumentoVisor } from "@/features/expediente/types";
import type { FuenteResuelta } from "../domain/citas";
import { coberturaAlDia } from "../domain/lectura";
import { TARJETA_INTERNA } from "./estilos-perfil";

const PEDIDO_RELECTURA =
  "Prepara una nueva versión de la idea con una lectura nueva del expediente. Varios archivos no tenían su texto listo cuando la propusiste.";

export function VistaEvidencia({
  fuentes,
  resaltada,
  onAbrirFuente,
  investigacion,
  busquedasWeb,
  documentosOmitidos,
  lectura,
  documentos,
  consultadosEnHilos,
  onPedirRelectura,
}: {
  fuentes: FuenteResuelta[];
  resaltada: number | null;
  onAbrirFuente: (fuente: FuenteResuelta) => void;
  investigacion: string | null;
  busquedasWeb: number;
  documentosOmitidos: string[];
  lectura?: Extract<EventoIdea, { tipo: "lectura" }>;
  /** El expediente de hoy. Sin él se muestra la cobertura que quedó en la traza. */
  documentos: DocumentoVisor[];
  consultadosEnHilos: string[];
  /** Deja en el compositor de Hugo el pedido de otra versión. Sin él, la idea no se puede ajustar. */
  onPedirRelectura?: (texto: string) => void;
}) {
  const reducir = useReducedMotion();
  const foto = lectura?.cobertura;
  const alDia = foto && documentos.length > 0 ? coberturaAlDia(foto, documentos, consultadosEnHilos, documentosOmitidos) : null;
  const cobertura = alDia?.cobertura ?? foto;
  const tardios = alDia?.tardios.length ?? 0;
  type Grupo = [string, string[], boolean?];
  const detalle: Grupo[] = cobertura ? [
    ["Lectura completa", cobertura.completos],
    ["Lectura parcial", cobertura.parciales, true],
    ["Disponibles, no consultados", cobertura.disponibles ?? []],
    ["Aún en proceso", cobertura.enProceso ?? [], true],
    // Las lecturas anteriores a `enProceso` mezclan los escaneados con los que aún se extraían.
    [cobertura.enProceso ? "Sin texto legible" : "Sin texto cuando Hugo leyó", cobertura.sinTexto, true],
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
              ? "La lectura completa incluye el archivo o todo el texto extraído. La parcial incluye una selección. Los disponibles tienen texto, pero Hugo no los abrió. Abre cada grupo para ver los nombres."
              : "Esta versión no distingue entre lecturas completas y parciales."}
          </p>
          {tardios > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200">
              <p className="min-w-0 flex-1 basis-56">
                {tardios === 1
                  ? "1 archivo no tenía su texto listo cuando Hugo propuso esta idea. Ya se puede leer, pero el perfil no lo tuvo en cuenta."
                  : `${tardios} archivos no tenían su texto listo cuando Hugo propuso esta idea. Ya se pueden leer, pero el perfil no los tuvo en cuenta.`}
              </p>
              {onPedirRelectura && (
                <button
                  type="button"
                  onClick={() => onPedirRelectura(PEDIDO_RELECTURA)}
                  className="shrink-0 cursor-pointer rounded-full border border-amber-400 bg-white px-3 py-1 font-medium transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-white/5 dark:hover:bg-white/10"
                >
                  Pedir nueva versión
                </button>
              )}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {grupos.map(([titulo, nombres, alerta]) => (
              <details key={titulo} className={cn("group min-w-0 self-start rounded-lg border p-2.5",
                alerta ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200"
                  : "border-slate-200 dark:border-white/10")}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium [&::-webkit-details-marker]:hidden">
                  <span>{titulo} ({nombres.length})</span>
                  <ChevronDown size={14} className="shrink-0 opacity-60 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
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
