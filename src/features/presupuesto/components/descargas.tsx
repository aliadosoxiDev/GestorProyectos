"use client";

import { Download } from "lucide-react";
import { BOTON_AGENTE } from "@/components/hugo/agente-hugo";
import { LineaBloqueo } from "@/features/proyectos/components/pedirle-a-hugo";
import { cn } from "@/lib/utils";
import { ARCHIVOS_PRESUPUESTO, urlArchivoPresupuesto, type ArchivoPresupuesto } from "../domain/archivos";
import { PEDIDO_ESTIMADOS } from "../domain/estimados";

/** Los Excel de las plantillas y el certificado de precios, generados con lo último que se guardó. */
export function DescargasPresupuesto({
  proyectoId,
  conCronograma,
  conRiesgos,
  bloqueoCertificado = null,
}: {
  proyectoId: string;
  conCronograma: boolean;
  /** Si el presupuesto lleva la matriz del rubro contingente (Reconstrucción). */
  conRiesgos: boolean;
  /** Por qué el certificado todavía no sale (estimados sin confirmar), o null. */
  bloqueoCertificado?: string | null;
}) {
  const archivos = (Object.keys(ARCHIVOS_PRESUPUESTO) as ArchivoPresupuesto[]).filter(
    (a) => (a !== "cronograma" || conCronograma) && (a !== "riesgos" || conRiesgos),
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {archivos.map((archivo) =>
          archivo === "certificado" && bloqueoCertificado ? (
            <span key={archivo} aria-disabled="true" className={cn(BOTON_AGENTE.secundario, "cursor-not-allowed py-1 opacity-50")}>
              <Download size={13} />
              {ARCHIVOS_PRESUPUESTO[archivo].etiqueta}
            </span>
          ) : (
            <a key={archivo} href={urlArchivoPresupuesto(proyectoId, archivo)} download className={cn(BOTON_AGENTE.secundario, "py-1")}>
              <Download size={13} />
              {ARCHIVOS_PRESUPUESTO[archivo].etiqueta}
            </a>
          ),
        )}
        <span className="text-xs text-slate-500 dark:text-slate-400">Con las plantillas vigentes y lo último que se guardó.</span>
      </div>
      {bloqueoCertificado && <LineaBloqueo bloqueo={{ motivo: bloqueoCertificado, pedido: PEDIDO_ESTIMADOS }} />}
    </div>
  );
}
