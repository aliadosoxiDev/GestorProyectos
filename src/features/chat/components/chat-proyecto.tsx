"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowLeftIcon, HistoryIcon, Maximize2Icon, MessageSquarePlus, Minimize2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownIA } from "@/components/markdown-ia";
import { Button } from "@/components/ui/button";
import { OrbeOxia } from "@/components/ui/orbe-oxia";
import { PromptBar, type PromptBarComando } from "@/components/ui/prompt-bar";
import { StrokeText } from "@/components/ui/stroke-text";
import { ThoughtLine } from "@/components/ui/thought-line";
import { cn } from "@/lib/utils";
import { abrirConversacion } from "../actions";
import { ESFUERZOS, type Esfuerzo, esfuerzoPorDefecto, MAX_CARACTERES_PREGUNTA } from "../schemas";
import type { ConversacionInicial, OpcionModelo } from "../types";
import { HistorialChat } from "./historial-chat";

/** Preguntas frecuentes: botones con el chat vacío y comandos `/` en la barra. */
const SUGERENCIAS = [
  { key: "resumen", name: "/resumen", description: "Resumen en cinco puntos", text: "Resume el proyecto en cinco puntos." },
  {
    key: "financiacion",
    name: "/financiacion",
    description: "Valor total y fuentes",
    text: "¿Cuál es el valor total y cómo se financia?",
  },
  {
    key: "certificados",
    name: "/certificados",
    description: "Certificados y vigencia",
    text: "¿Qué certificados trae el expediente y cuál es su vigencia?",
  },
  {
    key: "inconsistencias",
    name: "/inconsistencias",
    description: "Datos que no coinciden",
    text: "¿Hay datos que no coincidan entre documentos?",
  },
] satisfies PromptBarComando[];

type EtiquetaEsfuerzo = keyof typeof ESFUERZOS;
const ETIQUETAS_ESFUERZO = Object.keys(ESFUERZOS) as EtiquetaEsfuerzo[];
const etiquetaDe = (esfuerzo: Esfuerzo) => ETIQUETAS_ESFUERZO.find((e) => ESFUERZOS[e] === esfuerzo)!;
const esEtiqueta = (texto: string): texto is EtiquetaEsfuerzo => texto in ESFUERZOS;

const textoDe = (m: UIMessage) => m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");

/** Los errores de nuestra ruta ya vienen en español; los de red no. */
function textoDeError(error: Error): string {
  const propio = error.message && !/^(failed|network|load failed)/i.test(error.message) && error.message.length < 300;
  return propio ? error.message : "No se pudo enviar la pregunta. Revisa tu conexión e intenta de nuevo.";
}

export function ChatProyecto({
  proyectoId,
  inicial,
  tieneDocumentos,
  modelos,
}: {
  proyectoId: string;
  inicial: ConversacionInicial;
  tieneDocumentos: boolean;
  /** Modelos que se pueden elegir. El primero es el de por defecto. */
  modelos: OpcionModelo[];
}) {
  // Cambiar la llave reinicia useChat con otra conversación.
  const [conversacion, setConversacion] = useState(inicial);
  const [vista, setVista] = useState<"chat" | "historial">("chat");
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  // Vive aquí y no en la conversación: se conserva al abrir otra o empezar una nueva.
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoPorDefecto(modelos[0]?.esfuerzos ?? []));

  useEffect(() => {
    if (!pantallaCompleta) return;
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
      setPantallaCompleta(false);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [pantallaCompleta]);

  const nueva = () => {
    setConversacion({ id: crypto.randomUUID(), mensajes: [] });
    setVista("chat");
  };

  const abrir = async (id: string) => {
    if (id !== conversacion.id) setConversacion(await abrirConversacion(proyectoId, id));
    setVista("chat");
  };

  return (
    <section
      data-chat-fullscreen={pantallaCompleta ? "" : undefined}
      className={cn(
        "flex flex-col",
        pantallaCompleta
          ? "dark fondo-chat-pantalla-completa fixed inset-0 z-40 h-dvh min-h-0 text-slate-100"
          : "h-full min-h-0 bg-white text-slate-900",
      )}
      aria-label="oxIA"
    >
      <div
        className={cn(
          "flex h-12 shrink-0 items-center justify-between gap-4 px-4",
          pantallaCompleta ? "border-b border-transparent" : "border-b border-slate-200",
        )}
      >
        <h2 className="flex items-center gap-2">
          <OrbeOxia className="size-6" />
          <StrokeText
            text="oxIA"
            fontSize={16}
            fontWeight={600}
            letterSpacing={0}
            strokeWidth={0.6}
            drawDuration={1.2}
            strokeColor="currentColor"
            charColors={[
              undefined,
              undefined,
              "var(--color-marca)",
              pantallaCompleta ? "var(--color-azul-claro-marca)" : "var(--color-azul-marca)",
            ]}
            hoverRedraw
            style={{ width: "var(--stroke-text-width)" }}
          />
        </h2>
        <div className="flex items-center gap-1.5">
          {tieneDocumentos && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                className={cn(pantallaCompleta && "text-slate-300 hover:bg-white/10 hover:text-white")}
                onClick={() => setVista(vista === "chat" ? "historial" : "chat")}
                aria-label={vista === "chat" ? "Ver historial" : "Volver a la conversación"}
                title={vista === "chat" ? "Historial" : "Volver a la conversación"}
                aria-pressed={vista === "historial"}
              >
                {vista === "chat" ? <HistoryIcon /> : <ArrowLeftIcon />}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  pantallaCompleta && "border border-white/10 bg-white/8 text-slate-200 hover:bg-white/14 hover:text-white",
                )}
                onClick={nueva}
              >
                <MessageSquarePlus />
                Nueva conversación
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(pantallaCompleta && "text-slate-300 hover:bg-white/10 hover:text-white")}
            onClick={() => setPantallaCompleta((v) => !v)}
            aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
            title={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
            aria-pressed={pantallaCompleta}
          >
            {pantallaCompleta ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
        </div>
      </div>
      {tieneDocumentos ? (
        <>
          {vista === "historial" && (
            <HistorialChat
              proyectoId={proyectoId}
              activaId={conversacion.id}
              pantallaCompleta={pantallaCompleta}
              onAbrir={abrir}
              onBorrada={(id) => {
                if (id === conversacion.id) setConversacion({ id: crypto.randomUUID(), mensajes: [] });
              }}
            />
          )}
          {/* Oculta y no desmontada: una respuesta en curso sigue llegando mientras se mira el historial. */}
          <div className={vista === "historial" ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
            <Conversacion
              key={conversacion.id}
              proyectoId={proyectoId}
              conversacionId={conversacion.id}
              mensajesIniciales={conversacion.mensajes}
              modelos={modelos}
              modelo={modelo}
              onModelo={setModelo}
              esfuerzo={esfuerzo}
              onEsfuerzo={setEsfuerzo}
              pantallaCompleta={pantallaCompleta}
            />
          </div>
        </>
      ) : (
        <div className={cn(pantallaCompleta ? "flex flex-1 items-center justify-center p-4" : "")}>
          <p
            className={cn(
              "rounded-lg border border-dashed px-4 py-6 text-center text-sm",
              pantallaCompleta
                ? "max-w-md border-white/15 bg-white/5 text-slate-300"
                : "m-4 border-slate-300 text-slate-500",
            )}
          >
            Sube documentos al expediente para poder hacer preguntas sobre ellos.
          </p>
        </div>
      )}
    </section>
  );
}

function Conversacion({
  proyectoId,
  conversacionId,
  mensajesIniciales,
  modelos,
  modelo,
  onModelo,
  esfuerzo,
  onEsfuerzo,
  pantallaCompleta,
}: {
  proyectoId: string;
  conversacionId: string;
  mensajesIniciales: UIMessage[];
  modelos: OpcionModelo[];
  modelo: string | undefined;
  onModelo: (id: string) => void;
  esfuerzo: Esfuerzo;
  onEsfuerzo: (esfuerzo: Esfuerzo) => void;
  pantallaCompleta: boolean;
}) {
  const final = useRef<HTMLDivElement>(null);
  // Solo los niveles que distingue el modelo elegido.
  const esfuerzos = (modelos.find((m) => m.id === modelo) ?? modelos[0])?.esfuerzos ?? [];
  const esfuerzoVigente = esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoPorDefecto(esfuerzos);
  /** Hay una pregunta enviada en esta sesión: su indicador sigue visible al responder. */
  const [preguntoAqui, setPreguntoAqui] = useState(false);

  const { messages, sendMessage, status, stop, error, clearError } = useChat({
    id: conversacionId,
    messages: mensajesIniciales,
    transport: new DefaultChatTransport({
      api: `/api/proyectos/${proyectoId}/chat`,
      // Solo la pregunta nueva: el servidor lee el historial de la base.
      prepareSendMessagesRequest: ({ id, messages, body }) => ({
        body: { conversacionId: id, mensaje: messages.at(-1), modelo: body?.modelo, esfuerzo: body?.esfuerzo },
      }),
    }),
  });

  const ocupado = status === "submitted" || status === "streaming";
  const ultimo = messages.at(-1);
  // Pensando hasta que llega el primer texto de la respuesta.
  const pensando = status === "submitted" || (status === "streaming" && ultimo?.role === "assistant" && !textoDe(ultimo));
  const ultimaPreguntaId = messages.findLast((m) => m.role === "user")?.id;

  useEffect(() => {
    final.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, status]);

  const enviar = (texto: string, idModelo = modelo) => {
    const limpio = texto.trim();
    if (!limpio || ocupado) return;
    clearError();
    setPreguntoAqui(true);
    void sendMessage({ text: limpio }, { body: { modelo: idModelo, esfuerzo: esfuerzoVigente } });
  };

  const heroVacio = pantallaCompleta && messages.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "min-h-0 flex-1 overflow-y-auto p-4",
          heroVacio && "flex flex-col items-center justify-end pb-6",
        )}
      >
        <div
          className={cn(
            "space-y-4",
            pantallaCompleta && !heroVacio && "mx-auto w-full max-w-4xl space-y-6 py-4",
            heroVacio && "w-full max-w-2xl",
          )}
        >
          {messages.length === 0 &&
            (heroVacio ? (
              <h3 className="text-center text-2xl font-medium tracking-tight text-slate-100 sm:text-3xl">
                ¿Por dónde empezamos?
              </h3>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-500">
                  Pregunta lo que necesites sobre los documentos de este proyecto. Las respuestas citan el documento de
                  donde sale cada dato.
                </p>
                <div className="flex flex-col items-start gap-2">
                  {SUGERENCIAS.map((s) => (
                    <Button
                      key={s.key}
                      variant="outline"
                      size="sm"
                      className="h-auto max-w-full py-1.5 text-left whitespace-normal"
                      onClick={() => enviar(s.text)}
                    >
                      {s.text}
                    </Button>
                  ))}
                </div>
              </div>
            ))}

          {messages.map((m, i) => {
            const texto = textoDe(m);
            if (m.role === "user") {
              return (
                <div key={m.id} className="space-y-4">
                  <div className="flex justify-end">
                    <p
                      className={cn(
                        "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap",
                        pantallaCompleta ? "bg-white/10 text-slate-100" : "rounded-lg bg-slate-100 text-slate-900",
                      )}
                    >
                      {texto}
                    </p>
                  </div>
                  {preguntoAqui && m.id === ultimaPreguntaId && (
                    <ThoughtLine
                      label="Leyendo el expediente…"
                      doneLabel="Leyó el expediente en"
                      working={pensando}
                      fontSize={14}
                      className={pantallaCompleta ? "text-slate-400" : "text-slate-500"}
                    />
                  )}
                </div>
              );
            }
            if (!texto) return null;
            const escribiendo = status === "streaming" && i === messages.length - 1;
            return (
              <div key={m.id} className={cn("text-sm leading-relaxed", pantallaCompleta && "text-slate-100")}>
                <MarkdownIA isAnimating={escribiendo}>{texto}</MarkdownIA>
              </div>
            );
          })}

          {error && (
            <p
              role="alert"
              className={cn(
                "rounded-md px-3 py-2 text-sm",
                pantallaCompleta ? "border border-red-500/30 bg-red-950/60 text-red-200" : "bg-red-50 text-red-700",
              )}
            >
              {textoDeError(error)}
            </p>
          )}
          <div ref={final} />
        </div>
      </div>

      <div
        className={cn(
          heroVacio
            ? "flex flex-1 flex-col items-center justify-start px-4 pt-1 pb-6"
            : cn("shrink-0 p-3", pantallaCompleta && "px-4 pt-2 pb-5"),
        )}
      >
        <div className={cn("w-full", heroVacio ? "max-w-2xl" : pantallaCompleta && "mx-auto max-w-4xl")}>
          <PromptBar
            width="100%"
            background={pantallaCompleta ? "#1e2027" : "#ffffff"}
            color={pantallaCompleta ? "#f1f5f9" : "#0f172a"}
            menuBackground={pantallaCompleta ? "#272a34" : "#ffffff"}
            radius={pantallaCompleta ? 22 : 16}
            className={
              pantallaCompleta
                ? "[--pb-field-shadow:0_0_0_1px_rgb(255_255_255/0.1),0_16px_40px_rgb(0_0_0/0.45)]"
                : "[--pb-field-shadow:0_0_0_1px_#e2e8f0,0_1px_3px_rgb(15_23_42/0.06)]"
            }
            busy={ocupado}
            onSend={(texto, { model }) => {
              if (model) onModelo(model.key);
              enviar(texto, model?.key ?? modelo);
            }}
            // Visible aunque haya un solo modelo: así se sabe cuál va a responder.
            models={modelos.map((m) => ({ key: m.id, name: m.nombre, logo: m.logo ?? undefined }))}
            defaultModel={modelo}
            efforts={esfuerzos.map(etiquetaDe)}
            defaultEffort={etiquetaDe(esfuerzoVigente)}
            onEffortChange={(e) => {
              if (esEtiqueta(e)) onEsfuerzo(ESFUERZOS[e]);
            }}
            onStop={() => void stop()}
            commands={SUGERENCIAS}
            maxLength={MAX_CARACTERES_PREGUNTA}
            placeholder="Escribe tu pregunta o / para ver sugerencias"
            ariaLabel="Pregunta sobre el expediente"
          />
          {heroVacio && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {SUGERENCIAS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => enviar(s.text)}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 transition-colors hover:border-white/20 hover:bg-white/10 hover:text-white"
                >
                  {s.description}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
