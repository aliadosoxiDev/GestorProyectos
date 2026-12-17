"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PanelRightOpenIcon } from "lucide-react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import type { IdEtapa } from "@/features/proyectos/domain/etapas";
import { cn } from "@/lib/utils";
import type { ConversacionInicial, MetaAgenteEtapa } from "../types";
import { ChatHugo } from "./chat-hugo";
import type { OpcionModelo } from "@/lib/esfuerzos";

function etapaDesdeRuta(pathname: string): IdEtapa {
  if (pathname.endsWith("/estructuracion")) return "estructuracion";
  if (pathname.endsWith("/formulacion")) return "formulacion";
  return "ideacion";
}

/**
 * Contenedor lateral único de Hugo en las etapas del proyecto.
 * Adapta los controles a la fase que se está viendo sin desmontar la conversación.
 */
export function PanelLateralHugo({
  proyectoId,
  inicial,
  tieneDocumentos,
  modelos,
  slotIdeacion,
  slotEstructuracion,
  slotFormulacion,
  metaIdeacion,
  metaEstructuracion,
  metaFormulacion,
}: {
  proyectoId: string;
  inicial: ConversacionInicial;
  tieneDocumentos: boolean;
  modelos: OpcionModelo[];
  slotIdeacion?: ReactNode;
  slotEstructuracion?: ReactNode;
  slotFormulacion?: ReactNode;
  metaIdeacion?: MetaAgenteEtapa;
  metaEstructuracion?: MetaAgenteEtapa;
  metaFormulacion?: MetaAgenteEtapa;
}) {
  const pathname = usePathname();
  const etapa = etapaDesdeRuta(pathname);
  const espacio = useEspacioProyecto();
  const colapsado = espacio?.colapsado ?? false;
  const setColapsado = espacio?.setColapsado;

  const slotEtapa =
    etapa === "ideacion" ? slotIdeacion : etapa === "estructuracion" ? slotEstructuracion : slotFormulacion;
  const metaEtapa =
    etapa === "ideacion" ? metaIdeacion : etapa === "estructuracion" ? metaEstructuracion : metaFormulacion;

  return (
    <aside
      id="panel-hugo"
      className={cn(
        "shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white transition-[width] duration-200 lg:h-auto lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l dark:border-white/10 dark:bg-[#0d0e12]",
        colapsado ? "h-[38rem] lg:w-13" : "h-[38rem] lg:w-[24rem] xl:w-[27rem] 2xl:w-[29rem]",
      )}
    >
      {colapsado && (
        <div className="hidden h-full flex-col items-center justify-between py-3 lg:flex">
          <div className="flex flex-col items-center gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={() => setColapsado?.(false)}
              aria-label="Abrir panel de Hugo"
              title="Abrir panel de Hugo"
            >
              <PanelRightOpenIcon />
            </Button>
            <button
              type="button"
              onClick={() => setColapsado?.(false)}
              aria-label="Conversar con Hugo"
              title="Conversar con Hugo"
              className="flex cursor-pointer flex-col items-center gap-2 rounded-full p-1 transition-transform hover:scale-105"
            >
              <OrbeHugo className="size-7" />
              <span className="text-[11px] font-medium tracking-wide text-slate-600 [writing-mode:vertical-rl] dark:text-slate-300">
                Hugo
              </span>
            </button>
          </div>
        </div>
      )}

      <div className={cn("h-full", colapsado && "lg:hidden")}>
        <ChatHugo
          proyectoId={proyectoId}
          inicial={inicial}
          tieneDocumentos={tieneDocumentos}
          etapa={etapa}
          slotEtapa={slotEtapa}
          metaEtapa={metaEtapa}
          modelos={modelos}
          onColapsar={() => setColapsado?.(true)}
        />
      </div>
    </aside>
  );
}
