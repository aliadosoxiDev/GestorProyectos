"use client";

import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";

/**
 * Pastilla viva en el panel de Hugo mientras diligencia los formatos del
 * expediente tras aprobar la idea: mantiene el refresco activo con cualquier
 * carpeta abierta y lleva directo a los formatos.
 */
export function EstadoFormatosHugo({ href, terminados, total }: { href: string; terminados: number; total: number }) {
  return (
    <>
      <AutoRefresco activo cadaMs={2500} />
      <Link
        href={href}
        className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/90 bg-blue-50/80 px-3 py-1 text-[11px] font-medium tabular-nums text-blue-800 transition-colors hover:bg-blue-100/80 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200 dark:hover:bg-blue-500/25"
      >
        <OrbeHugo className="size-3.5" />
        <Loader2 size={11} className="shrink-0 animate-spin text-blue-600 dark:text-blue-300" />
        <span>
          {total > 0 ? `Hugo está llenando formatos (${terminados} de ${total})` : "Hugo está preparando los formatos…"}
        </span>
        <ArrowRight size={11} className="shrink-0 opacity-70" />
      </Link>
    </>
  );
}
