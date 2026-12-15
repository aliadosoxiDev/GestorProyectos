import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRealtime } from "inngest/react";
import { ArrowRight, ArrowUp, CheckCircle2, Paperclip } from "lucide-react";
import { CLASE_COMPOSITOR_HUGO, CLASE_TARJETA_HUGO, HaloHugo, MarcaHugo } from "@/components/hugo-identidad";
import { OrbeHugo } from "@/components/orbe-hugo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { solicitarEntrevista, tokenEntrevista } from "../../actions";
import { canalEntrevista, respuestaSchema, type Mensaje, type Respuesta, type Turno } from "../../entrevista";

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
  modo = "idea",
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
  modo?: "idea" | "expediente";
  fichaLista?: boolean;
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

  const sugerencias = [...new Set([...(mensajes.at(-1)?.opciones ?? []), OPCION_RESPALDO])];
  const estadoCabecera = leyendo
    ? "Leyendo expediente…"
    : turno
      ? "Escribiendo…"
      : fichaLista
        ? "Datos clave listos"
        : "Paso 1 de 2";

  return (
    <section className={cn(CLASE_TARJETA_HUGO, "flex min-h-0 flex-1 flex-col rounded-[24px] p-4 sm:p-5")}>
      <HaloHugo className="opacity-25 dark:opacity-65" />

      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-white/8">
        <MarcaHugo
          orbeClassName="size-8"
          subtitulo={modo === "expediente" ? "Entrevista de expediente" : "De idea a ficha"}
        />
        <span
          className={cn(
            "rounded-full border px-2.5 py-1 text-[11px] font-medium",
            fichaLista && !ocupado
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
              : "border-slate-200/80 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300",
          )}
        >
          {estadoCabecera}
        </span>
      </div>

      <div
        ref={lista}
        role="log"
        className="scroll-sutil min-h-[180px] max-h-[52vh] flex-1 space-y-4 overflow-y-auto py-4 pr-2 text-sm leading-relaxed lg:min-h-36 lg:max-h-none"
      >
        {mensajes.map((m, i) =>
          m.autor === "usuario" ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-slate-100 px-4 py-2.5 text-sm text-slate-900 dark:bg-white/10 dark:text-slate-100">
                <span className="sr-only">Tú </span>
                {m.texto}
              </p>
            </div>
          ) : (
            <p key={i} className="max-w-[92%] whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">
              <span className="sr-only">Hugo </span>
              {m.texto}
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
      </div>

      {fichaLista && !ocupado && (
        <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/75 px-3.5 py-2.5 dark:border-blue-500/25 dark:bg-blue-950/35">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-azul-marca dark:text-azul-claro-marca" />
            <div className="text-xs">
              <p className="font-semibold text-slate-900 dark:text-slate-100">Ya tenemos los datos clave de tu ficha</p>
              <p className="text-slate-600 dark:text-slate-300">Puedes seguir afinando con Hugo o pasar a revisarla.</p>
            </div>
          </div>
          <Button type="button" size="sm" onClick={revisar} className="gap-1.5 px-3.5">
            Revisar ficha
            <ArrowRight size={14} />
          </Button>
        </div>
      )}

      {!ocupado && (
        <div className="mb-2.5 flex shrink-0 flex-wrap gap-1.5">
          {sugerencias.map((opcion) => {
            const respaldo = opcion === OPCION_RESPALDO;
            return (
              <button
                key={opcion}
                type="button"
                onClick={() => enviar(opcion)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-left text-xs font-medium transition-colors",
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

      <form
        onSubmit={(e) => {
          e.preventDefault();
          responder();
        }}
        className={cn(CLASE_COMPOSITOR_HUGO, "shrink-0 p-3 transition-shadow focus-within:ring-2 focus-within:ring-blue-500/30")}
      >
        <textarea
          aria-label="Respuesta para Hugo"
          placeholder="Escribe tu respuesta…"
          rows={2}
          maxLength={2500}
          className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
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
              Adjuntar documentos
            </button>
          ) : (
            <span />
          )}
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-[11px] text-muted-foreground sm:inline">Enter para enviar</span>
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
