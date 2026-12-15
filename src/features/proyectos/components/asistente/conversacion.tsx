import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRealtime } from "inngest/react";
import { ArrowUp, Paperclip } from "lucide-react";
import { MarcaHugo } from "@/components/hugo-identidad";
import { Button } from "@/components/ui/button";
import { solicitarEntrevista, tokenEntrevista } from "../../actions";
import { canalEntrevista, respuestaSchema, type Mensaje, type Respuesta, type Turno } from "../../entrevista";

const temas = ["resultado"] as const;

function Espera({ turno, usuarioId, terminar }: {
  turno: Turno;
  usuarioId: string;
  terminar: (respuesta: Respuesta | null) => void;
}) {
  const canal = useMemo(() => canalEntrevista(usuarioId, turno.id), [usuarioId, turno.id]);
  const token = useCallback(() => tokenEntrevista(turno.id), [turno.id]);
  const { messages, connectionStatus } = useRealtime({ channel: canal, topics: temas, token, pauseOnHidden: false });
  const enviado = useRef(false);
  const finalizar = useEffectEvent(terminar);

  useEffect(() => {
    const timer = window.setTimeout(() => finalizar(null), 90000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (connectionStatus === "open" && !enviado.current) {
      enviado.current = true;
      void solicitarEntrevista(turno).catch(() => finalizar(null));
    }
  }, [connectionStatus, turno]);

  const resultado = messages.byTopic.resultado;
  useEffect(() => {
    if (resultado) finalizar(respuestaSchema.safeParse(resultado.data.respuesta).data ?? null);
  }, [resultado]);

  return <p role="status" className="animate-pulse text-sm text-muted-foreground">Hugo está preparando tu ficha…</p>;
}

export function Conversacion({ mensajes, turno, usuarioId, enviar, terminar, leyendo, revisar, adjuntar, error, reintentar }: {
  mensajes: Mensaje[];
  turno: Turno | null;
  usuarioId: string;
  enviar: (texto: string) => void;
  terminar: (respuesta: Respuesta | null) => void;
  leyendo: boolean;
  revisar: () => void;
  adjuntar?: () => void;
  error: boolean;
  reintentar: () => void;
}) {
  const [texto, setTexto] = useState("");
  const lista = useRef<HTMLDivElement>(null);
  const ocupado = leyendo || Boolean(turno);
  useEffect(() => {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }, [mensajes, turno, error]);

  function responder() {
    if (!texto.trim() || ocupado) return;
    enviar(texto.trim());
    setTexto("");
  }

  return (
    <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
      <div className="flex items-center justify-between gap-2">
        <MarcaHugo orbeClassName="size-8" />
        <Button variant="outline" disabled={ocupado} onClick={revisar}>Revisar ficha</Button>
      </div>
      <div ref={lista} role="log" className="max-h-[42vh] space-y-4 overflow-y-auto pr-2 text-sm leading-relaxed">
        {mensajes.map((m, i) => (
          <p key={i} className={`max-w-[90%] whitespace-pre-wrap break-words ${m.autor === "usuario" ? "ml-auto rounded-2xl rounded-br-sm bg-azul-marca px-4 py-3 text-white" : ""}`}>
            <span className="sr-only">{m.autor === "usuario" ? "Tú" : "Hugo"} </span>{m.texto}
          </p>
        ))}
        {turno && <Espera key={turno.id} turno={turno} usuarioId={usuarioId} terminar={terminar} />}
        {error && <p role="alert">Hugo no pudo responder. <button disabled={ocupado} onClick={reintentar} className="underline">Reintentar</button> o continúa en la ficha.</p>}
      </div>
      {!ocupado && <div className="flex flex-wrap gap-2">
        {[...new Set([...(mensajes.at(-1)?.opciones ?? []), "Todavía no lo sé"])].map((opcion) =>
          <button key={opcion} onClick={() => enviar(opcion)} className="rounded-full border px-3 py-1.5 text-xs hover:bg-muted">{opcion}</button>)}
      </div>}
      <form onSubmit={(e) => { e.preventDefault(); responder(); }} className="rounded-2xl border bg-background p-3 focus-within:ring-2 focus-within:ring-blue-400">
        <textarea aria-label="Respuesta para Hugo" placeholder="Escribe tu respuesta…" rows={3} maxLength={2500}
          className="w-full resize-none bg-transparent text-sm outline-none" value={texto} onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              responder();
            }
          }} />
        <div className="flex items-center justify-between">
          {adjuntar && <button type="button" disabled={ocupado} onClick={adjuntar} className="flex items-center gap-2 text-xs hover:underline"><Paperclip size={15} /> Adjuntar documentos</button>}
          <Button type="submit" aria-label="Enviar respuesta" disabled={ocupado || !texto.trim()} className="ml-auto rounded-full bg-azul-marca text-white"><ArrowUp /></Button>
        </div>
      </form>
    </section>
  );
}
