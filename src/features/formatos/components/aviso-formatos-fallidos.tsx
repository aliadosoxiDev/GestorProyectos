import Link from "next/link";
import { ArrowRight, TriangleAlert } from "lucide-react";

/**
 * Aviso en el panel de Hugo cuando algún formato del expediente no se pudo
 * llenar. No relanza nada: lleva a los formatos, donde cada uno se
 * reintenta por separado sin tocar los que ya están listos.
 */
export function AvisoFormatosFallidos({ fallidos, href }: { fallidos: number; href: string }) {
  const texto =
    fallidos === 1
      ? "1 formato no se pudo llenar. Revísalo en Formatos"
      : `${fallidos} formatos no se pudieron llenar. Revísalos en Formatos`;

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium tabular-nums text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/10"
    >
      <TriangleAlert size={11} className="shrink-0 text-amber-600 dark:text-amber-400" />
      <span>{texto}</span>
      <ArrowRight size={11} className="shrink-0 opacity-70" />
    </Link>
  );
}
