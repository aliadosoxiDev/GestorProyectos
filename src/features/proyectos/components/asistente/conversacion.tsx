import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRealtime } from "inngest/react";
import { ArrowRight, CheckCircle2, Paperclip } from "lucide-react";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { Button } from "@/components/ui/button";
import { PromptBar, type PromptBarFuente } from "@/components/ui/prompt-bar";
import { cn } from "@/lib/utils";
import { solicitarEntrevista, tokenEntrevista } from "../../actions";
import { sugerenciasBreves, canalEntrevista, respuestaSchema, type Mensaje, type Respuesta, type Turno } from "../../entrevista";

const ESPERA_MS = 90_000;
/** Abrir un archivo de Drive y contar sus filas toma más que contestar (ver `PLAZO_CONSULTA_MS` en `entrevistar.ts`). */
const ESPERA_CON_ARCHIVOS_MS = 240_000;
const temas = ["resultado"] as const;
const OPCION_RESPALDO = "Todavía no lo sé";
const fuentes: PromptBarFuente[] = [
  { key: "documentos", name: "Adjuntar documentos", description: "Hugo los lee y completa la ficha", icon: Paperclip, attach: true },
];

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

  const conArchivos = !turno.lectura && Boolean(turno.archivos?.length || turno.carpetaDriveId);

  useEffect(() => {
    const timer = window.setTimeout(() => finalizar(null), conArchivos ? ESPERA_CON_ARCHIVOS_MS : ESPERA_MS);
    return () => clearTimeout(timer);
  }, [conArchivos]);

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
      <span className="animate-pulse">{conArchivos ? "Hugo está revisando tus archivos y la ficha…" : "Hugo está preparando tu ficha…"}</span>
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

  function responder(escrito: string) {
    if (!escrito || ocupado) return;
    enviar(escrito);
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

      <div className="shrink-0 [--pb-tema-bg:#ffffff] [--pb-tema-ink:#0f172a] [--pb-tema-menu:#ffffff] dark:[--pb-tema-bg:#1e2027] dark:[--pb-tema-ink:#f1f5f9] dark:[--pb-tema-menu:#272a34]">
        <PromptBar
          width="100%"
          dictation
          background="var(--pb-tema-bg)"
          color="var(--pb-tema-ink)"
          menuBackground="var(--pb-tema-menu)"
          sparkColor="#e5533a"
          radius={22}
          className="[--pb-field-shadow:0_0_0_1px_rgb(15_23_42/0.12),0_12px_32px_rgb(15_23_42/0.08)] dark:[--pb-field-shadow:0_0_0_1px_rgb(255_255_255/0.1),0_16px_40px_rgb(0_0_0/0.45)]"
          value={texto}
          onValueChange={setTexto}
          inputRef={textoRef}
          onSend={responder}
          sources={adjuntar ? fuentes : undefined}
          onAttach={() => {
            adjuntar?.();
            return null;
          }}
          disabled={ocupado}
          maxLength={2500}
          placeholder={ocupado ? "Hugo está trabajando" : "Escribe tu respuesta"}
          ariaLabel="Respuesta para Hugo"
        />
      </div>
    </section>
  );
}
