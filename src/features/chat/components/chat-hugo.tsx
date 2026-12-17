"use client";

import { ArrowLeftIcon, HistoryIcon, Loader2Icon, Maximize2Icon, MessageCircleIcon, MessageSquarePlus, Minimize2Icon, PanelRightCloseIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { Button } from "@/components/ui/button";
import { RubberSegment } from "@/components/ui/rubber-segment";
import { useEspacioProyecto, type ModoPanelHugo } from "@/features/proyectos/components/espacio-proyecto";
import type { IdEtapa } from "@/features/proyectos/domain/etapas";
import { cn } from "@/lib/utils";
import type { PropuestaAccionEtapa } from "../acciones-etapa";
import { abrirConversacion } from "../actions";
import { ProveedorCabeceraHugo } from "@/features/conversaciones/components/cabecera-hugo";
import type { ConversacionInicial, MetaAgenteEtapa } from "../types";
import { HistorialChat } from "./historial-chat";
import { Conversacion } from "./conversacion";
import { type Esfuerzo, esfuerzoPorDefecto, type OpcionModelo } from "@/lib/esfuerzos";

const ETIQUETA_ETAPA: Record<IdEtapa, string> = {
  ideacion: "Ideación",
  estructuracion: "Estructuración",
  formulacion: "Formulación",
};

const PUNTO_TONO_PESTANA: Record<MetaAgenteEtapa["tono"], string> = {
  neutro: "bg-slate-400 dark:bg-slate-500",
  trabajando: "bg-blue-500",
  accion: "bg-blue-600 dark:bg-blue-400",
  exito: "bg-emerald-500",
  alerta: "bg-amber-500",
  error: "bg-rose-500",
};

/**
 * Panel de Hugo. Con `proyectoId` responde sobre el proyecto (su ficha, su
 * ideación y su expediente si ya tiene documentos) y la biblioteca normativa.
 * Con null es el chat de cartera de la página de inicio, sobre todos los
 * proyectos.
 */
export function ChatHugo({
  proyectoId,
  inicial,
  tieneDocumentos = true,
  etapa,
  slotEtapa,
  metaEtapa,
  modelos,
  onCerrar,
  onColapsar,
}: {
  proyectoId: string | null;
  inicial?: ConversacionInicial;
  /** Orienta las sugerencias según si ya hay documentos cargados o no. */
  tieneDocumentos?: boolean;
  /** Etapa actual del proyecto cuando el chat vive dentro de un proyecto. */
  etapa?: IdEtapa;
  /** Controles y estado propios de la etapa activa, en su pestaña dedicada. */
  slotEtapa?: ReactNode;
  /** Estado resumido del agente de la etapa activa para la pestaña superior. */
  metaEtapa?: MetaAgenteEtapa;
  /** Modelos que se pueden elegir. El primero es el de por defecto. */
  modelos: OpcionModelo[];
  /** Si el panel se puede cerrar (el flotante del inicio), muestra el botón y Escape lo cierra. */
  onCerrar?: () => void;
  /** Si el panel lateral del proyecto se puede plegar, muestra el botón en la cabecera. */
  onColapsar?: () => void;
}) {
  const espacio = useEspacioProyecto();
  // Conversaciones montadas: la visible y las que siguen respondiendo en
  // segundo plano. Desmontar una a media respuesta perdía el stream y el
  // indicador de lo que Hugo estaba haciendo.
  const [montadas, setMontadas] = useState<ConversacionInicial[]>(() => [
    inicial ?? { id: crypto.randomUUID(), mensajes: [] },
  ]);
  const [activaId, setActivaId] = useState(() => montadas[0]!.id);
  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(() => new Set());
  const [vista, setVista] = useState<"chat" | "historial">("chat");
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [hayMensajes, setHayMensajes] = useState(() => (inicial?.mensajes.length ?? 0) > 0);
  const [modoLocal, setModoLocal] = useState<ModoPanelHugo>("agente");
  // Vive aquí y no en la conversación: se conserva al abrir otra o empezar una nueva.
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoPorDefecto(modelos[0]?.esfuerzos ?? []));

  const conAgente = Boolean(slotEtapa);
  const modo: ModoPanelHugo = conAgente ? (espacio?.modoPanel ?? modoLocal) : "chat";
  const cambiarModo = useCallback(
    (siguiente: ModoPanelHugo) => {
      if (espacio) espacio.setModoPanel(siguiente);
      else setModoLocal(siguiente);
    },
    [espacio],
  );

  useEffect(() => {
    if (!pantallaCompleta && !onCerrar) return;
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Si hay un menú de PromptBar o una tabla/diagrama en pantalla completa, Escape cierra eso primero.
      if (
        document.querySelector(
          '.prompt-bar__menu, [data-streamdown="table-fullscreen"], [data-streamdown="mermaid-fullscreen"]',
        )
      ) {
        return;
      }
      if (pantallaCompleta) setPantallaCompleta(false);
      else onCerrar?.();
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [pantallaCompleta, onCerrar]);

  const cerrar = () => {
    setPantallaCompleta(false);
    onCerrar?.();
  };

  const alCambiarOcupado = useCallback((id: string, ocupado: boolean) => {
    setEnCurso((actual) => {
      if (actual.has(id) === ocupado) return actual;
      const siguiente = new Set(actual);
      if (ocupado) siguiente.add(id);
      else siguiente.delete(id);
      return siguiente;
    });
  }, []);

  /** Muestra `c` y desmonta las que ya no hacen falta: ni visibles ni respondiendo. */
  const activar = (c: ConversacionInicial) => {
    setMontadas((lista) => [...lista.filter((x) => x.id !== c.id && enCurso.has(x.id)), lista.find((x) => x.id === c.id) ?? c]);
    setActivaId(c.id);
    setVista("chat");
  };

  const nueva = () => {
    activar({ id: crypto.randomUUID(), mensajes: [] });
    setHayMensajes(false);
  };

  const abrir = async (id: string) => {
    // Si sigue montada (por ejemplo, respondiendo), se muestra tal cual está.
    const montada = montadas.find((c) => c.id === id);
    if (montada) {
      activar(montada);
      return;
    }
    const cargada = await abrirConversacion(proyectoId, id);
    activar(cargada);
    setHayMensajes(cargada.mensajes.length > 0);
  };

  // Hay una respuesta en curso en otra conversación: el historial lo avisa.
  const otraEnCurso = [...enCurso].some((id) => id !== activaId);
  const algunaEnCurso = enCurso.size > 0;
  const mostrarChat = modo === "chat" || !conAgente;
  // Hueco de la cabecera donde el agente de etapa pone su selector de hilos.
  const [ranuraAgente, setRanuraAgente] = useState<HTMLDivElement | null>(null);
  const mostrarHalo = mostrarChat && vista === "chat" && !hayMensajes;

  const aplicarPropuesta = useCallback(
    (propuesta: PropuestaAccionEtapa) => {
      setPantallaCompleta(false);
      if (!espacio) return;
      if (propuesta.llevaIndicaciones && propuesta.indicaciones) {
        espacio.enviarAAjustes(propuesta.indicaciones);
      } else {
        espacio.abrirPanelHugo("agente");
      }
    },
    [espacio],
  );

  // Agente o Consultas. En pantalla completa va al centro de la cabecera y no gasta una franja.
  const selectorModo = (
    <RubberSegment
      aria-label="Modo del panel de Hugo"
      value={modo}
      onChange={(valor) => cambiarModo(valor)}
      size="sm"
      equalSlots
      className="w-full"
      items={[
        {
          value: "agente",
          label: (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {metaEtapa?.enProceso ? (
                <Loader2Icon className="size-3 shrink-0 animate-spin text-blue-600 dark:text-blue-400" aria-hidden />
              ) : (
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    PUNTO_TONO_PESTANA[metaEtapa?.tono ?? "neutro"],
                    metaEtapa?.requiereAccion && "animate-pulse",
                  )}
                />
              )}
              <span className="truncate">{metaEtapa?.titulo ?? "Agente de etapa"}</span>
            </span>
          ),
        },
        {
          value: "chat",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <MessageCircleIcon className="size-3.5 shrink-0" aria-hidden />
              <span>Consultas</span>
              {algunaEnCurso && (
                <span
                  aria-hidden
                  className="size-1.5 shrink-0 animate-pulse rounded-full bg-blue-600 dark:bg-blue-400"
                />
              )}
            </span>
          ),
        },
      ]}
    />
  );

  return (
    <section
      data-chat-hugo=""
      className={cn(
        "relative isolate flex flex-col overflow-hidden bg-white text-slate-900 [--pb-tema-bg:#ffffff] [--pb-tema-ink:#0f172a] [--pb-tema-menu:#ffffff] dark:bg-[#0d0e12] dark:text-slate-100 dark:[--pb-tema-bg:#1e2027] dark:[--pb-tema-ink:#f1f5f9] dark:[--pb-tema-menu:#272a34]",
        pantallaCompleta ? "fixed inset-0 z-40 h-dvh min-h-0" : "h-full min-h-0",
      )}
      aria-label="Hugo"
    >
      <HaloHugo completo={pantallaCompleta} visible={mostrarHalo} />
      <div className="relative flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 dark:border-white/10">
        <h2 className="min-w-0 shrink-0">
          <MarcaHugo subtitulo={etapa ? ETIQUETA_ETAPA[etapa] : undefined} />
        </h2>
        {conAgente && pantallaCompleta && (
          <div className="absolute top-1/2 left-1/2 hidden w-88 -translate-x-1/2 -translate-y-1/2 md:block">{selectorModo}</div>
        )}
        <div className="flex min-w-0 items-center gap-1">
          {conAgente && (
            <div
              ref={setRanuraAgente}
              className={cn("min-w-0 max-w-60 items-center gap-1", mostrarChat ? "hidden" : "flex")}
            />
          )}
          {mostrarChat && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                className="relative text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                onClick={() => setVista(vista === "chat" ? "historial" : "chat")}
                aria-label={
                  vista === "chat"
                    ? otraEnCurso
                      ? "Ver historial. Hugo está respondiendo en otra conversación"
                      : "Ver historial"
                    : "Volver a la conversación"
                }
                title={
                  vista === "chat"
                    ? otraEnCurso
                      ? "Historial. Hugo está respondiendo en otra conversación"
                      : "Historial"
                    : "Volver a la conversación"
                }
                aria-pressed={vista === "historial"}
              >
                {vista === "chat" ? <HistoryIcon /> : <ArrowLeftIcon />}
                {vista === "chat" && otraEnCurso && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 size-2 animate-pulse rounded-full bg-blue-600 ring-2 ring-white dark:bg-blue-400 dark:ring-[#0d0e12]"
                  />
                )}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="border border-slate-200 bg-slate-100/80 text-slate-700 hover:bg-slate-200/80 hover:text-slate-900 dark:border-white/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14 dark:hover:text-white"
                onClick={nueva}
              >
                <MessageSquarePlus />
                Nueva conversación
              </Button>
            </>
          )}
          {/* Los dos modos se pueden ver en pantalla completa. */}
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            onClick={() => setPantallaCompleta((v) => !v)}
            aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
            title={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
            aria-pressed={pantallaCompleta}
          >
            {pantallaCompleta ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
          {onColapsar && !pantallaCompleta && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="hidden text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={onColapsar}
              aria-label="Ocultar panel de Hugo"
              title="Ocultar panel de Hugo"
            >
              <PanelRightCloseIcon />
            </Button>
          )}
          {onCerrar && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={cerrar}
              aria-label="Cerrar Hugo"
              title="Cerrar"
            >
              <XIcon />
            </Button>
          )}
        </div>
      </div>

      {conAgente && (
        <div
          className={cn(
            "shrink-0 border-b border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]",
            pantallaCompleta && "md:hidden",
          )}
        >
          {selectorModo}
        </div>
      )}

      {conAgente && (
        <div className={cn("flex min-h-0 flex-1 flex-col", modo !== "agente" && "hidden")}>
          <ProveedorCabeceraHugo ranura={ranuraAgente} pantallaCompleta={pantallaCompleta}>
            {slotEtapa}
          </ProveedorCabeceraHugo>
        </div>
      )}

      <div className={mostrarChat ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        {vista === "historial" && (
          <HistorialChat
            proyectoId={proyectoId}
            activaId={activaId}
            enCurso={enCurso}
            pantallaCompleta={pantallaCompleta}
            onAbrir={abrir}
            onBorrada={(id) => {
              setMontadas((lista) => lista.filter((c) => c.id !== id));
              if (id === activaId) nueva();
            }}
          />
        )}
        {/* Ocultas y no desmontadas: una respuesta en curso sigue llegando mientras se mira el historial u otra conversación. */}
        {montadas.map((c) => {
          const visible = vista === "chat" && c.id === activaId;
          return (
            <div key={c.id} className={visible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <Conversacion
                proyectoId={proyectoId}
                tieneDocumentos={tieneDocumentos}
                etapa={etapa}
                conversacionId={c.id}
                mensajesIniciales={c.mensajes}
                activa={c.id === activaId}
                modelos={modelos}
                modelo={modelo}
                onModelo={setModelo}
                esfuerzo={esfuerzo}
                onEsfuerzo={setEsfuerzo}
                pantallaCompleta={pantallaCompleta}
                onTieneMensajes={setHayMensajes}
                onOcupado={alCambiarOcupado}
                onAplicarPropuesta={espacio ? aplicarPropuesta : undefined}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
