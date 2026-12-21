"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { HistoryIcon, Maximize2Icon, Minimize2Icon, PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import { MarcaHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ProveedorVistaPreviaHugo } from "@/components/hugo/vista-previa-hugo";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ProveedorCabeceraHugo } from "@/features/conversaciones/components/cabecera-hugo";
import { MemoriaProyecto } from "@/features/conversaciones/components/memoria-proyecto";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import type { IdEtapa } from "@/features/proyectos/domain/etapas";
import { cn } from "@/lib/utils";
import { ConsultasAnteriores } from "./consultas-anteriores";

const ETIQUETA_ETAPA: Record<IdEtapa, string> = {
  ideacion: "Ideación",
  estructuracion: "Estructuración",
  formulacion: "Formulación",
};

const BOTON_CABECERA =
  "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white";

function etapaDesdeRuta(pathname: string): IdEtapa {
  if (pathname.endsWith("/estructuracion")) return "estructuracion";
  if (pathname.endsWith("/formulacion")) return "formulacion";
  return "ideacion";
}

/**
 * El panel de Hugo en las etapas del proyecto: los hilos del proyecto, con
 * Hugo y todas sus herramientas. La etapa que se ve decide qué hilos muestra
 * (los del ideador en Ideación, los del proyecto en Estructuración y
 * Formulación). El historial abre las consultas anteriores de la persona, de
 * solo lectura.
 */
export function PanelLateralHugo({
  proyectoId,
  tieneConsultas,
  slotIdeacion,
  slotEstructuracion,
  slotFormulacion,
}: {
  proyectoId: string;
  /** La persona tiene consultas de cuando había chat de Consultas: se ve el botón del historial. */
  tieneConsultas: boolean;
  slotIdeacion: ReactNode;
  slotEstructuracion: ReactNode;
  slotFormulacion: ReactNode;
}) {
  const pathname = usePathname();
  const etapa = etapaDesdeRuta(pathname);
  const espacio = useEspacioProyecto();
  const colapsado = espacio?.colapsado ?? false;
  const setColapsado = espacio?.setColapsado;
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  // Las consultas se abren en un llamado de Hugo: cuando el artefacto lo vuelve a llamar (Pedirle a Hugo), vuelven los hilos.
  const llamado = espacio?.llamado ?? 0;
  const [consultasEn, setConsultasEn] = useState<number | null>(null);
  const consultas = consultasEn === llamado;

  const slot = etapa === "ideacion" ? slotIdeacion : etapa === "estructuracion" ? slotEstructuracion : slotFormulacion;

  useEffect(() => {
    if (!pantallaCompleta) return;
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Si hay un menú de PromptBar, la vista previa lateral o una tabla o un diagrama en pantalla completa, Escape cierra eso primero.
      if (
        document.querySelector(
          '.prompt-bar__menu, [data-vista-previa-hugo], [data-streamdown="table-fullscreen"], [data-streamdown="mermaid-fullscreen"]',
        )
      ) {
        return;
      }
      setPantallaCompleta(false);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [pantallaCompleta]);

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
              className={BOTON_CABECERA}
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

      <section
        data-chat-hugo=""
        aria-label="Hugo"
        className={cn(
          "relative isolate flex flex-col overflow-hidden bg-white text-slate-900 [--pb-tema-bg:#ffffff] [--pb-tema-ink:#0f172a] [--pb-tema-menu:#ffffff] dark:bg-[#0d0e12] dark:text-slate-100 dark:[--pb-tema-bg:#1e2027] dark:[--pb-tema-ink:#f1f5f9] dark:[--pb-tema-menu:#272a34]",
          pantallaCompleta ? "fixed inset-0 z-40 h-dvh min-h-0" : "h-full min-h-0",
          colapsado && "lg:hidden",
        )}
      >
        <div className="relative flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 dark:border-white/10">
          <h2 className="min-w-0 shrink-0">
            <MarcaHugo subtitulo={ETIQUETA_ETAPA[etapa]} />
          </h2>
          <div className="flex min-w-0 items-center gap-1">
            <MemoriaProyecto key={proyectoId} proyectoId={proyectoId} />
            {tieneConsultas && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className={cn(
                        BOTON_CABECERA,
                        consultas && "bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-white",
                      )}
                      onClick={() => setConsultasEn(consultas ? null : llamado)}
                      aria-label={consultas ? "Volver a los hilos" : "Ver tus consultas anteriores"}
                      aria-pressed={consultas}
                    />
                  }
                >
                  <HistoryIcon aria-hidden />
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {consultas ? "Volver a los hilos" : "Tus consultas anteriores"}
                </TooltipContent>
              </Tooltip>
            )}
            <span aria-hidden className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/15" />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className={BOTON_CABECERA}
                    onClick={() => setPantallaCompleta((v) => !v)}
                    aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
                    aria-pressed={pantallaCompleta}
                  />
                }
              >
                {pantallaCompleta ? <Minimize2Icon aria-hidden /> : <Maximize2Icon aria-hidden />}
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
              </TooltipContent>
            </Tooltip>
            {!pantallaCompleta && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className={cn("hidden lg:inline-flex", BOTON_CABECERA)}
                      onClick={() => setColapsado?.(true)}
                      aria-label="Ocultar panel de Hugo"
                    />
                  }
                >
                  <PanelRightCloseIcon aria-hidden />
                </TooltipTrigger>
                <TooltipContent side="bottom">Ocultar panel</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {/* Los hilos no se desmontan al mirar las consultas: una respuesta en curso sigue llegando. */}
        <ProveedorVistaPreviaHugo pantallaCompleta={pantallaCompleta} claveContexto={`${etapa}:${consultas ? "consultas" : "hilos"}`}>
          <div className={cn("flex min-h-0 flex-1 flex-col", consultas && "hidden")}>
            <ProveedorCabeceraHugo pantallaCompleta={pantallaCompleta}>
              {slot}
            </ProveedorCabeceraHugo>
          </div>
          {consultas && <ConsultasAnteriores proyectoId={proyectoId} pantallaCompleta={pantallaCompleta} />}
        </ProveedorVistaPreviaHugo>
      </section>
    </aside>
  );
}
