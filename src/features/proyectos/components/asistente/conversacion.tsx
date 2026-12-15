import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRealtime } from "inngest/react";
import { ArrowRight, ArrowUp, CheckCircle2, Paperclip } from "lucide-react";
import { OrbeHugo } from "@/components/orbe-hugo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { solicitarEntrevista, tokenEntrevista } from "../../actions";
import { sugerenciasBreves, canalEntrevista, respuestaSchema, type Mensaje, type Respuesta, type Turno } from "../../entrevista";

const temas = ["resultado"] as const;
const OPCION_RESPALDO = "Todavía no lo sé";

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

  return (
    <div role="status" className="flex items-center gap-2.5 text-sm text-muted-foreground">
      <OrbeHugo className="size-4" />
      <span className="animate-pulse">Hugo está preparando tu ficha…</span>
    </div>
  );
}

export function Conversacion({
  mensajes,
  turno,
  usuarioId,
  panel,
  soltar,
  fichaLista = false,
  enviar,
  terminar,
  leyendo,
  revisar,
  adjuntar,
  error,
  reintentar,
}: {
  mensajes: Mensaje[];
  turno: Turno | null;
  usuarioId: string;
  panel: ReactNode;
  soltar: (transferencia: DataTransfer) => void;
  fichaLista?: boolean;
  enviar: (texto: string) => void;
  terminar: (respuesta: Respuesta | null) => void;
  leyendo: boolean;
  revisar: () => void;
  adjuntar?: () => void;
  error: boolean;
  reintentar: () => void;
}) {
  const textoRef = useRef<HTMLTextAreaElement>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [profundizar, setProfundizar] = useState(false);
  const [texto, setTexto] = useState("");
  const lista = useRef<HTMLDivElement>(null);
  const ocupado = leyendo || Boolean(turno);
  useEffect(() => {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }, [mensajes, turno, error, fichaLista, profundizar]);

  function responder() {
    if (!texto.trim() || ocupado) return;
    enviar(texto.trim());
    setTexto("");
  }

  const opciones = sugerenciasBreves(mensajes.at(-1)?.opciones ?? []);
  const sugerencias = [...new Set([...opciones, OPCION_RESPALDO])];

  function sugerir(opcion: string) {
    setTexto(opcion);
    textoRef.current?.focus();
  }

  return (
    <section
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setArrastrando(!ocupado);
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastrando(false); }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setArrastrando(false);
        if (!ocupado) soltar(e.dataTransfer);
      }}
      className="relative flex min-h-0 flex-1 flex-col rounded-2xl border bg-white p-3 shadow-xs sm:p-5 dark:bg-[#121824]">
      {arrastrando && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-blue-500 bg-blue-50/95 font-medium dark:bg-blue-950/95">
          Suelta los documentos para que Hugo los lea
        </div>
      )}
      <header className="flex shrink-0 items-center gap-3 border-b pb-3">
        <OrbeHugo className="size-9" />
        <div className="flex-1">
          <h2 className="font-semibold">Hugo</h2>
          <p className="text-xs text-muted-foreground">{leyendo ? "Leyendo expediente…" : "Asistente de proyectos"}</p>
        </div>
        {panel}
      </header>

      <div
        ref={lista}
        role="log"
        className="scroll-sutil min-h-0 flex-1 space-y-5 overflow-y-auto py-5 pr-2 text-[15px] leading-relaxed [overflow-wrap:anywhere]"
      >
        {mensajes.map((m, i) =>
          m.autor === "usuario" ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-blue-50 px-4 py-2.5 text-slate-900 dark:bg-white/10 dark:text-slate-100">
                <span className="sr-only">Tú </span>
                {m.texto}
              </p>
            </div>
          ) : (
            <p key={i} className="max-w-[70ch] whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">
              <span className="sr-only">Hugo </span>
              {m.texto.split(/(¿[^?]+\?)/g).map((parte, indice) =>
                indice % 2 ? <strong key={indice} className="font-semibold">{parte}</strong> : parte
              )}
            </p>
          ),
        )}
        {turno && <Espera key={turno.id} turno={turno} usuarioId={usuarioId} terminar={terminar} />}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200"
          >
            <span>Hugo no pudo responder.</span>
            <div className="flex items-center gap-3">
              <button type="button" disabled={ocupado} onClick={reintentar} className="font-medium underline underline-offset-2">
                Reintentar
              </button>
              <button type="button" disabled={ocupado} onClick={revisar} className="font-medium underline underline-offset-2">
                Revisar ficha
              </button>
            </div>
          </div>
        )}

        {fichaLista && !ocupado && !profundizar && (
          <div className="space-y-3 rounded-xl bg-blue-50 p-4 text-sm dark:bg-blue-950/40">
            <p className="flex items-center gap-2 font-semibold"><CheckCircle2 size={16} /> Ya puedes crear el proyecto</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" size="sm" onClick={revisar}>Revisar ficha <ArrowRight size={14} /></Button>
              <button type="button" className="text-xs font-medium hover:underline" onClick={() => {
                setProfundizar(true);
                enviar("Quiero seguir profundizando en el proyecto. Ayúdame con el siguiente detalle.");
              }}>Seguir profundizando</button>
            </div>
          </div>
        )}

        {!ocupado && !error && !texto && (!fichaLista || opciones.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {sugerencias.map((opcion) => {
              const respaldo = opcion === OPCION_RESPALDO;
              return (
                <button
                  key={opcion}
                  type="button"
                  onClick={() => sugerir(opcion)}
                  className={cn(
                    "cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                    respaldo
                      ? "border-dashed border-slate-200 bg-transparent text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700 dark:border-white/15 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200"
                      : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300",
                  )}
                >
                  {opcion}
                </button>
              );
            })}
          </div>
        )}

      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          responder();
        }}
        className="shrink-0 rounded-2xl border border-input px-3 py-2.5 shadow-xs transition-shadow focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15"
      >
        <textarea
          ref={textoRef}
          aria-label="Respuesta para Hugo"
          placeholder="Escribe tu respuesta…"
          rows={1}
          maxLength={2500}
          className="block max-h-[16dvh] min-h-6 w-full resize-none [field-sizing:content] bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              responder();
            }
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          {adjuntar ? (
            <button
              type="button"
              disabled={ocupado}
              onClick={adjuntar}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-slate-100"
            >
              <Paperclip size={14} />
              Adjuntar
            </button>
          ) : (
            <span />
          )}
          <div className="ml-auto flex items-center gap-3">
            <Button
              type="submit"
              size="icon-lg"
              aria-label="Enviar respuesta"
              disabled={ocupado || !texto.trim()}
              className="rounded-full"
            >
              <ArrowUp size={16} />
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
