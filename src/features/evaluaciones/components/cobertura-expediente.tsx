import { ChevronDown } from "lucide-react";
import type { EvaluacionDetalle } from "../types";

const etiquetas = {
  lotes: "Texto enviado por lotes, selección para el dictamen",
  recortado: "Texto recortado",
  omitido: "Fuera del límite",
  sin_texto: "Sin texto legible",
  texto: "Texto extraído sin recorte adicional",
  archivo: "Archivo original",
  referencia: "Referencia de biblioteca",
};

export function CoberturaExpediente({ versiones }: Pick<EvaluacionDetalle, "versiones">) {
  const grupos = Object.entries(etiquetas).map(([estado, etiqueta]) => ({
    estado, etiqueta, filas: versiones.filter((v) => v.cobertura === estado),
  })).filter((grupo) => grupo.filas.length);
  if (!grupos.length) return null;
  const lotes = versiones.filter((v) => v.cobertura === "lotes").length;
  const parciales = versiones.filter((v) => v.cobertura === "recortado").length;
  const sinContenido = versiones.filter((v) => v.cobertura === "omitido" || v.cobertura === "sin_texto").length;
  const soportes = versiones.filter((v) => v.cobertura && v.cobertura !== "referencia").length;
  return (
    <details className="group/cobertura rounded-xl border bg-card p-4 text-sm">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-2 font-medium [&::-webkit-details-marker]:hidden">
        <span>
          Cobertura del expediente
          <span className="ml-2 text-muted-foreground">{soportes - sinContenido} de {soportes} soportes con contenido enviado</span>
          {lotes > 0 && <span className="mt-1 block text-muted-foreground">Hugo revisó por lotes el texto extraído de {lotes} archivos. El dictamen usa fragmentos seleccionados.</span>}
          {(parciales > 0 || sinContenido > 0) && (
            <span className="mt-1 block text-amber-700 dark:text-amber-400">
              Con recortes ({parciales}), sin contenido ({sinContenido}). Revisa estos archivos antes de solicitar soportes.
            </span>
          )}
        </span>
        <ChevronDown size={15} className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-open/cobertura:rotate-180" aria-hidden />
      </summary>
      <p className="my-3 text-muted-foreground">
        Cobertura de la lectura previa y de la primera corrida. El texto extraído puede resumir tablas u omitir elementos del original.
      </p>
      {grupos.map(({ estado, etiqueta, filas }) => (
        <details key={estado} className="group/estado border-t py-2">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
            <span>{etiqueta} ({filas.length})</span>
            <ChevronDown size={14} className="shrink-0 text-muted-foreground transition-transform group-open/estado:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-2 max-h-56 space-y-1 overflow-auto pl-4 text-muted-foreground">
            {filas.map((v) => <li className="break-words" key={v.versionId}>{v.nombre} (v{v.version.numero})</li>)}
          </ul>
        </details>
      ))}
    </details>
  );
}
