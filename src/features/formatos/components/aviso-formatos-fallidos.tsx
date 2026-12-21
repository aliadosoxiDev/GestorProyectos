import Link from "next/link";
import { ArrowDownLeft, TriangleAlert } from "lucide-react";

/**
 * Aviso en el panel de Hugo cuando algún formato del expediente no se pudo
 * llenar. No relanza nada: lleva al paso de formatos, donde cada uno se
 * reintenta por separado sin tocar los que ya están listos.
 */
export function AvisoFormatosFallidos({ fallidos, href }: { fallidos: number; href: string }) {
  const texto =
    fallidos === 1
      ? "1 formato no se pudo llenar. Revísalo en el expediente"
      : `${fallidos} formatos no se pudieron llenar. Revísalos en el expediente`;

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/90 bg-amber-50/80 px-3 py-1 text-[11px] font-medium tabular-nums text-amber-800 transition-colors hover:bg-amber-100/80 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
    >
      <TriangleAlert size={11} className="shrink-0" />
      <span>{texto}</span>
      <ArrowDownLeft size={11} className="shrink-0 opacity-70" />
    </Link>
  );
}
