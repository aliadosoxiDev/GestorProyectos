"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { ArrowUp, MessageSquarePlus, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Streamdown } from "streamdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_CARACTERES_PREGUNTA } from "../schemas";
import type { ConversacionInicial } from "../types";

const SUGERENCIAS = [
  "Resume el proyecto en cinco puntos.",
  "¿Cuál es el valor total y cómo se financia?",
  "¿Qué certificados trae el expediente y cuál es su vigencia?",
  "¿Hay datos que no coincidan entre documentos?",
];

/** Los errores de nuestra ruta ya vienen en español; los de red no. */
function textoDeError(error: Error): string {
  const propio = error.message && !/^(failed|network|load failed)/i.test(error.message) && error.message.length < 300;
  return propio ? error.message : "No se pudo enviar la pregunta. Revisa tu conexión e intenta de nuevo.";
}

export function ChatProyecto({
  proyectoId,
  inicial,
  tieneDocumentos,
}: {
  proyectoId: string;
  inicial: ConversacionInicial;
  tieneDocumentos: boolean;
}) {
  // Cambiar la llave reinicia useChat con una conversación vacía.
  const [conversacion, setConversacion] = useState(inicial);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Preguntar al expediente</h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setConversacion({ id: crypto.randomUUID(), mensajes: [] })}
        >
          <MessageSquarePlus />
          Nueva conversación
        </Button>
      </div>
      {tieneDocumentos ? (
        <Conversacion
          key={conversacion.id}
          proyectoId={proyectoId}
          conversacionId={conversacion.id}
          mensajesIniciales={conversacion.mensajes}
        />
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-500">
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
}: {
  proyectoId: string;
  conversacionId: string;
  mensajesIniciales: UIMessage[];
}) {
  const [pregunta, setPregunta] = useState("");
  const final = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, stop, error, clearError } = useChat({
    id: conversacionId,
    messages: mensajesIniciales,
    transport: new DefaultChatTransport({
      api: `/api/proyectos/${proyectoId}/chat`,
      // Solo la pregunta nueva: el servidor lee el historial de la base.
      prepareSendMessagesRequest: ({ id, messages }) => ({
        body: { conversacionId: id, mensaje: messages.at(-1) },
      }),
    }),
  });

  const ocupado = status === "submitted" || status === "streaming";

  useEffect(() => {
    final.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, status]);

  const enviar = (texto: string) => {
    const limpio = texto.trim();
    if (!limpio || ocupado) return;
    clearError();
    void sendMessage({ text: limpio });
    setPregunta("");
  };

  return (
    <div className="flex flex-col rounded-lg border border-slate-200 bg-white">
      <div className="max-h-[32rem] min-h-48 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              Pregunta lo que necesites sobre los documentos de este proyecto. Las respuestas citan el documento de
              donde sale cada dato.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGERENCIAS.map((s) => (
                <Button key={s} variant="outline" size="sm" onClick={() => enviar(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => {
          const texto = m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("");
          if (m.role === "user") {
            return (
              <div key={m.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-lg bg-slate-100 px-3 py-2 text-sm whitespace-pre-wrap">{texto}</p>
              </div>
            );
          }
          const escribiendo = status === "streaming" && i === messages.length - 1;
          return (
            <div key={m.id} className="text-sm leading-relaxed">
              <Streamdown isAnimating={escribiendo}>{texto}</Streamdown>
            </div>
          );
        })}

        {status === "submitted" && <p className="animate-pulse text-sm text-slate-500">Leyendo el expediente…</p>}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {textoDeError(error)}
          </p>
        )}
        <div ref={final} />
      </div>

      <form
        className="flex items-end gap-2 border-t border-slate-200 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          enviar(pregunta);
        }}
      >
        <Textarea
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value)}
          onKeyDown={(e) => {
            // Enter envía y Shift+Enter hace salto de línea.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              enviar(pregunta);
            }
          }}
          maxLength={MAX_CARACTERES_PREGUNTA}
          placeholder="Escribe tu pregunta sobre el expediente"
          aria-label="Pregunta sobre el expediente"
          className="max-h-40 min-h-10 resize-none"
        />
        {ocupado ? (
          <Button type="button" variant="outline" size="icon-lg" onClick={() => void stop()} aria-label="Detener">
            <Square />
          </Button>
        ) : (
          <Button type="submit" size="icon-lg" disabled={!pregunta.trim()} aria-label="Enviar pregunta">
            <ArrowUp />
          </Button>
        )}
      </form>
    </div>
  );
}
