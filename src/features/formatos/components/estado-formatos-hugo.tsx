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
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium tabular-nums text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/10"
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
