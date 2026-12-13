"use client";

import { Download } from "lucide-react";
import { BOTON_AGENTE } from "@/components/agente-hugo";
import { cn } from "@/lib/utils";
import { ARCHIVOS_PRESUPUESTO, urlArchivoPresupuesto, type ArchivoPresupuesto } from "../archivos";

/** Los Excel de las plantillas y el certificado de precios, generados con lo último que se guardó. */
export function DescargasPresupuesto({ proyectoId, conCronograma }: { proyectoId: string; conCronograma: boolean }) {
  const archivos = (Object.keys(ARCHIVOS_PRESUPUESTO) as ArchivoPresupuesto[]).filter((a) => a !== "cronograma" || conCronograma);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {archivos.map((archivo) => (
        <a key={archivo} href={urlArchivoPresupuesto(proyectoId, archivo)} download className={cn(BOTON_AGENTE.secundario, "py-1")}>
          <Download size={13} />
          {ARCHIVOS_PRESUPUESTO[archivo].etiqueta}
        </a>
      ))}
      <span className="text-xs text-slate-500 dark:text-slate-400">Con las plantillas de Aliados Oxi y lo último que se guardó.</span>
    </div>
  );
}
