import type { ReactNode } from "react";
import type { Bloque } from "@/lib/bloques-de-texto";

export function BloqueDocumento({
  bloque: b,
  encabezadoFila,
  resaltado = false,
}: {
  bloque: Bloque;
  encabezadoFila?: ReactNode;
  resaltado?: boolean;
}) {
  if (b.tipo === "titulo") {
    return <h3 className="pt-2 text-[13px] font-semibold text-slate-800 dark:text-slate-100">{b.texto}</h3>;
  }
  if (b.tipo === "pagina") {
    return (
      <p className="pt-3 text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">{b.texto}</p>
    );
  }
  if (b.tipo === "parrafo") {
    return <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">{b.texto}</p>;
  }

  const [principal, ...resto] = b.celdas;
  return (
    <div
      data-numeral={b.numeral ?? undefined}
      className={`rounded-lg px-3 py-2 transition-colors ${
        resaltado ? "bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-500/10 dark:ring-blue-400/30" : b.numeral ? "bg-slate-50 dark:bg-white/3" : ""
      }`}
    >
      {encabezadoFila}
      <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">{principal}</p>
      {resto.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
          {resto.map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </p>
      )}
    </div>
  );
}
