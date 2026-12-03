"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowLeftIcon, HistoryIcon, MessageSquarePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";
import { Button } from "@/components/ui/button";
import { PromptBar, type PromptBarComando } from "@/components/ui/prompt-bar";
import { Strands } from "@/components/ui/strands";
import { StrokeText } from "@/components/ui/stroke-text";
import { ThoughtLine } from "@/components/ui/thought-line";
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

/** Paleta del logo de oxIA en los papeles de Strands: rojo, naranja, ámbar, blanco cálido, celeste, azul y violeta. */
const COLORES_LOGO = ["#e5433a", "#f07a3a", "#f6a46a", "#ffdcc0", "#8fd3f0", "#3d7fdb", "#5b3fa6"];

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
  // Vive aquí y no en la conversación: se conserva al abrir otra o empezar una nueva.
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoPorDefecto(modelos[0]?.esfuerzos ?? []));

  const nueva = () => {
    setConversacion({ id: crypto.randomUUID(), mensajes: [] });
    setVista("chat");
  };

  const abrir = async (id: string) => {
    if (id !== conversacion.id) setConversacion(await abrirConversacion(proyectoId, id));
    setVista("chat");
  };

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="oxIA">
      <div className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-4">
        <h2 className="flex items-center gap-2">
          {/* Orbe vivo con la paleta y el remolino del logo. Las hebras van en la diagonal del remolino y `isolate` limita el `screen` al fondo del orbe. */}
          <span aria-hidden className="fondo-logo-oxia relative isolate size-6 shrink-0 overflow-hidden rounded-full">
            <Strands
              colors={COLORES_LOGO}
              glassSize={1.2}
              spread={1.4}
              thickness={1.3}
              intensity={0.75}
              glow={0.5}
              saturation={0.9}
              energy={0.75}
              className="-rotate-35 mix-blend-screen"
            />
          </span>
          <StrokeText
            text="oxIA"
            fontSize={16}
            fontWeight={600}
            letterSpacing={0}
            strokeWidth={0.6}
            drawDuration={1.2}
            strokeColor="#F07A3A"
            hoverRedraw
            style={{ width: "var(--stroke-text-width)" }}
          />
        </h2>
        {tieneDocumentos && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setVista(vista === "chat" ? "historial" : "chat")}
              aria-label={vista === "chat" ? "Ver historial" : "Volver a la conversación"}
              title={vista === "chat" ? "Historial" : "Volver a la conversación"}
              aria-pressed={vista === "historial"}
            >
              {vista === "chat" ? <HistoryIcon /> : <ArrowLeftIcon />}
            </Button>
            <Button variant="ghost" size="sm" onClick={nueva}>
              <MessageSquarePlus />
              Nueva conversación
            </Button>
          </div>
        )}
      </div>
      {tieneDocumentos ? (
        <>
          {vista === "historial" && (
            <HistorialChat
              proyectoId={proyectoId}
              activaId={conversacion.id}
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
            />
          </div>
        </>
      ) : (
        <p className="m-4 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
          Sube documentos al expediente para poder hacer preguntas sobre ellos.
        </p>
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
}: {
  proyectoId: string;
  conversacionId: string;
  mensajesIniciales: UIMessage[];
  modelos: OpcionModelo[];
  modelo: string | undefined;
  onModelo: (id: string) => void;
  esfuerzo: Esfuerzo;
  onEsfuerzo: (esfuerzo: Esfuerzo) => void;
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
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
        )}

        {messages.map((m, i) => {
          const texto = textoDe(m);
          if (m.role === "user") {
            return (
              <div key={m.id} className="space-y-4">
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-lg bg-slate-100 px-3 py-2 text-sm whitespace-pre-wrap">{texto}</p>
                </div>
                {preguntoAqui && m.id === ultimaPreguntaId && (
                  <ThoughtLine
                    label="Leyendo el expediente…"
                    doneLabel="Leyó el expediente en"
                    working={pensando}
                    fontSize={14}
                    className="text-slate-500"
                  />
                )}
              </div>
            );
          }
          if (!texto) return null;
          const escribiendo = status === "streaming" && i === messages.length - 1;
          return (
            <div key={m.id} className="text-sm leading-relaxed">
              <Streamdown isAnimating={escribiendo}>{texto}</Streamdown>
            </div>
          );
        })}

        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {textoDeError(error)}
          </p>
        )}
        <div ref={final} />
      </div>

      <div className="shrink-0 p-3">
        <PromptBar
          width="100%"
          background="#ffffff"
          color="#0f172a"
          menuBackground="#ffffff"
          className="[--pb-field-shadow:0_0_0_1px_#e2e8f0,0_1px_3px_rgb(15_23_42/0.06)]"
          busy={ocupado}
          onSend={(texto, { model }) => {
            if (model) onModelo(model.key);
            enviar(texto, model?.key ?? modelo);
          }}
          // Visible aunque haya un solo modelo: así se sabe cuál va a responder.
          models={modelos.map((m) => ({ key: m.id, name: m.nombre }))}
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
      </div>
    </div>
  );
}
