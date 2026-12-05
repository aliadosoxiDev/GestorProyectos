"use client";

import { DownloadIcon, FileSearchIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RubberSegment } from "@/components/ui/rubber-segment";
import { BloqueFuente } from "@/features/requisitos/components/visor-fuente";
import type { Bloque } from "@/features/requisitos/fuente";
import type { ArchivoBiblioteca } from "../server/biblioteca";

/**
 * El archivo abierto: el texto extraído (lo que leen los agentes) o el
 * original tal como lo publicó la ART. La página lo monta con `key` por
 * archivo, así que cada uno abre en el texto.
 */
export function VisorDocumento({ archivo, bloques }: { archivo: ArchivoBiblioteca | null; bloques: Bloque[] }) {
  const [modo, setModo] = useState<"texto" | "original">("texto");

  if (!archivo) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500 shadow-sm dark:border-white/10 dark:bg-[#121824] dark:text-slate-400">
        Elige un archivo para verlo.
      </section>
    );
  }

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100svh-4rem)] dark:border-white/10 dark:bg-[#121824]">
      <div className="flex items-start gap-x-3 border-b border-slate-100 px-4 py-3 dark:border-white/10">
        <FileSearchIcon size={15} className="mt-0.5 shrink-0 text-slate-700 dark:text-slate-300" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">{archivo.titulo}</h2>
          <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-500 dark:text-slate-400">
            {archivo.version && <span>Versión {archivo.version}</span>}
            <span>{modo === "texto" ? "Texto extraído, el que leen los agentes" : "Archivo original"}</span>
          </p>
        </div>
        <RubberSegment
          aria-label="Cómo ver el documento"
          size="sm"
          items={[
            { value: "texto" as const, label: "Texto" },
            { value: "original" as const, label: "Original" },
          ]}
          value={modo}
          onChange={setModo}
        />
        <Button variant="outline" size="sm" render={<a href={`/api/referencia/${archivo.id}`} />} nativeButton={false}>
          <DownloadIcon />
          {archivo.extension}
        </Button>
      </div>

      {modo === "original" ? (
        <iframe
          src={`/api/referencia/${archivo.id}/vista`}
          title={`Original de ${archivo.titulo}`}
          className="h-[70svh] w-full flex-1 bg-white lg:h-auto"
        />
      ) : (
        <div className="scroll-sutil relative max-h-[70svh] flex-1 space-y-2 overflow-y-auto px-4 py-4 lg:max-h-none">
          {bloques.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Este archivo no tiene texto extraído. Míralo en el original.</p>
          ) : (
            bloques.map((b, i) => <BloqueFuente key={i} bloque={b} codigos={[]} resaltado={false} elegido={null} onCodigo={() => {}} />)
          )}
        </div>
      )}
    </section>
  );
}
