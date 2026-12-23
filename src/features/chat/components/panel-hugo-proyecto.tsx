"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { HistoryIcon, LightbulbIcon, Maximize2Icon, Minimize2Icon, PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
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

/** Lo que tapa a los hilos del proyecto: los de la idea ya cerrada o las consultas de antes. */
type Aparte = "idea" | "consultas";

/**
 * El panel de Hugo del proyecto: los hilos de la etapa en que va, con Hugo y
 * todas sus herramientas. No depende de la carpeta abierta, así que moverse
 * por el escritorio no cambia de conversación. Desde la cabecera se consultan,
 * de solo lectura, los hilos de la idea cuando el proyecto ya avanzó y las
 * consultas anteriores de la persona.
 */
export function PanelHugoProyecto({
  proyectoId,
  etapa,
  tieneConsultas,
  hilosIdea,
  children,
}: {
  proyectoId: string;
  /** La etapa en que va el proyecto. */
  etapa: IdEtapa;
  /** La persona tiene conversaciones del antiguo chat de Consultas en el proyecto. */
  tieneConsultas: boolean;
  /** Los hilos de Ideación, solo cuando el proyecto ya pasó de esa etapa. */
  hilosIdea?: ReactNode;
  /** Los hilos con que se trabaja ahora. */
  children: ReactNode;
}) {
  const espacio = useEspacioProyecto();
  const colapsado = espacio?.colapsado ?? false;
  const setColapsado = espacio?.setColapsado;
  const pantallaCompleta = espacio?.pantallaCompleta ?? false;
  const setPantallaCompleta = espacio?.setPantallaCompleta;
  const { documento = null, abrirDocumento, cerrarDocumento } = espacio ?? {};
  const escritorio = useMemo(
    () => (abrirDocumento && cerrarDocumento ? { abierto: documento, abrir: abrirDocumento, cerrar: cerrarDocumento } : undefined),
    [documento, abrirDocumento, cerrarDocumento],
  );
  // Lo aparte se abre en un llamado de Hugo: cuando una carpeta lo vuelve a llamar (Pedirle a Hugo), vuelven los hilos.
  const llamado = espacio?.llamado ?? 0;
  const [abierto, setAbierto] = useState<{ que: Aparte; en: number } | null>(null);
  const aparte = abierto?.en === llamado ? abierto.que : null;
  const [lugarSelector, setLugarSelector] = useState<HTMLElement | null>(null);
  const alternar = (que: Aparte) => {
    setAbierto(aparte === que ? null : { que, en: llamado });
    // Al lado del hilo, el documento es de la conversación que se deja. En el escritorio se queda.
    if (pantallaCompleta) cerrarDocumento?.();
  };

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
      setPantallaCompleta?.(false);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [pantallaCompleta, setPantallaCompleta]);

  return (
    <aside
      id="panel-hugo"
      className={cn(
        "h-full overflow-hidden bg-white dark:bg-[#0d0e12]",
        colapsado && "lg:border-r lg:border-slate-200 lg:dark:border-white/10",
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
              <PanelLeftOpenIcon />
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
        <div className="@container relative flex h-12 shrink-0 items-center gap-2 border-b border-slate-100 px-4 dark:border-white/10">
          <h2 className="min-w-0 shrink-0">
            <MarcaHugo subtitulo={ETIQUETA_ETAPA[etapa]} />
          </h2>
          {/* Aquí pone su selector de chats el hilo que se ve. */}
          <div ref={setLugarSelector} className="flex min-w-0 flex-1 items-center gap-1 pl-1" />
          <div className="flex shrink-0 items-center gap-1">
            <MemoriaProyecto key={proyectoId} proyectoId={proyectoId} />
            {hilosIdea && (
              <BotonAparte activo={aparte === "idea"} onClick={() => alternar("idea")} ver="Ver los chats de la idea">
                <LightbulbIcon aria-hidden />
              </BotonAparte>
            )}
            {tieneConsultas && (
              <BotonAparte activo={aparte === "consultas"} onClick={() => alternar("consultas")} ver="Ver tus consultas anteriores">
                <HistoryIcon aria-hidden />
              </BotonAparte>
            )}
            <span aria-hidden className="mx-1 h-4 w-px bg-slate-200 dark:bg-white/15" />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className={BOTON_CABECERA}
                    onClick={() => setPantallaCompleta?.(!pantallaCompleta)}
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
                  <PanelLeftCloseIcon aria-hidden />
                </TooltipTrigger>
                <TooltipContent side="bottom">Ocultar panel</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>

        {/* Los hilos no se desmontan al mirar lo aparte: una respuesta en curso sigue llegando. */}
        <ProveedorVistaPreviaHugo pantallaCompleta={pantallaCompleta} escritorio={escritorio}>
          <ProveedorCabeceraHugo pantallaCompleta={pantallaCompleta} lugarSelector={aparte ? null : lugarSelector}>
            <div className={cn("flex min-h-0 flex-1 flex-col", aparte && "hidden")}>{children}</div>
          </ProveedorCabeceraHugo>
          {aparte === "idea" && (
            <ProveedorCabeceraHugo pantallaCompleta={pantallaCompleta} lugarSelector={lugarSelector}>
              <div className="flex min-h-0 flex-1 flex-col">{hilosIdea}</div>
            </ProveedorCabeceraHugo>
          )}
          {aparte === "consultas" && <ConsultasAnteriores proyectoId={proyectoId} pantallaCompleta={pantallaCompleta} />}
        </ProveedorVistaPreviaHugo>
      </section>
    </aside>
  );
}

function BotonAparte({ activo, onClick, ver, children }: { activo: boolean; onClick: () => void; ver: string; children: ReactNode }) {
  const texto = activo ? "Volver a los chats" : ver;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(BOTON_CABECERA, activo && "bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-white")}
            onClick={onClick}
            aria-label={texto}
            aria-pressed={activo}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{texto}</TooltipContent>
    </Tooltip>
  );
}
