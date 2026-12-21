"use client";

import { ArrowLeftIcon, HistoryIcon, Maximize2Icon, MessageSquarePlus, Minimize2Icon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { ProveedorVistaPreviaHugo } from "@/components/hugo/vista-previa-hugo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { abrirConversacion } from "../actions";
import type { ConversacionInicial } from "../types";
import { HistorialChat } from "./historial-chat";
import { Conversacion } from "./conversacion";
import { type Esfuerzo, esfuerzoPorDefecto, type OpcionModelo } from "@/lib/esfuerzos";

/**
 * El chat de cartera de la página de inicio: Hugo contesta sobre todos los
 * proyectos y la biblioteca normativa. Cada persona ve solo sus
 * conversaciones. Lo de un proyecto se habla en sus hilos.
 */
export function ChatHugo({
  modelos,
  onCerrar,
}: {
  /** Modelos que se pueden elegir. El primero es el de por defecto. */
  modelos: OpcionModelo[];
  /** Si el panel se puede cerrar, muestra el botón y Escape lo cierra. */
  onCerrar?: () => void;
}) {
  // Conversaciones montadas: la visible y las que siguen respondiendo en
  // segundo plano. Desmontar una a media respuesta perdía el stream y el
  // indicador de lo que Hugo estaba haciendo.
  const [montadas, setMontadas] = useState<ConversacionInicial[]>(() => [{ id: crypto.randomUUID(), mensajes: [] }]);
  const [activaId, setActivaId] = useState(() => montadas[0]!.id);
  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(() => new Set());
  const [vista, setVista] = useState<"chat" | "historial">("chat");
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [hayMensajes, setHayMensajes] = useState(false);
  // Vive aquí y no en la conversación: se conserva al abrir otra o empezar una nueva.
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoPorDefecto(modelos[0]?.esfuerzos ?? []));

  useEffect(() => {
    if (!pantallaCompleta && !onCerrar) return;
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Si hay un menú de PromptBar, la vista previa lateral o una tabla/diagrama en pantalla completa, Escape cierra eso primero.
      if (
        document.querySelector(
          '.prompt-bar__menu, [data-vista-previa-hugo], [data-streamdown="table-fullscreen"], [data-streamdown="mermaid-fullscreen"]',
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
    const cargada = await abrirConversacion(null, id);
    activar(cargada);
    setHayMensajes(cargada.mensajes.length > 0);
  };

  // Hay una respuesta en curso en otra conversación: el historial lo avisa.
  const otraEnCurso = [...enCurso].some((id) => id !== activaId);
  const mostrarHalo = vista === "chat" && !hayMensajes;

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
          <MarcaHugo />
        </h2>
        <div className="flex min-w-0 items-center gap-1">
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

      <ProveedorVistaPreviaHugo pantallaCompleta={pantallaCompleta} claveContexto={`${vista}:${activaId}`}>
        {vista === "historial" && (
          <HistorialChat
            proyectoId={null}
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
              />
            </div>
          );
        })}
      </ProveedorVistaPreviaHugo>
    </section>
  );
}
