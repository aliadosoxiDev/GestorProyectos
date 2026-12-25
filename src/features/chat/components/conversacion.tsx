import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, type UIMessage } from "ai";
import { Fragment, useEffect, useRef, useState } from "react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { useAutoVistaPreviaHugo } from "@/components/hugo/vista-previa-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { cn } from "@/lib/utils";
import { detenerRespuestaCartera } from "../actions";
import { AVISO_DETENIDA } from "../detenida";
import { MENSAJE_FALLIDO, pasosDe, sinLlamadasEscritas, soloConsultoBiblioteca } from "../pasos";
import { MAX_CARACTERES_PREGUNTA } from "../schemas";
import { PromptBar } from "@/components/ui/prompt-bar";
import { TEXTOS_CARTERA } from "../sugerencias";
import { textoDe } from "../texto-mensaje";
import { ESFUERZOS, type Esfuerzo, esfuerzoPorDefecto, type OpcionModelo } from "@/lib/esfuerzos";

type EtiquetaEsfuerzo = keyof typeof ESFUERZOS;
const ETIQUETAS_ESFUERZO = Object.keys(ESFUERZOS) as EtiquetaEsfuerzo[];
const etiquetaDe = (esfuerzo: Esfuerzo) => ETIQUETAS_ESFUERZO.find((e) => ESFUERZOS[e] === esfuerzo)!;
const esEtiqueta = (texto: string): texto is EtiquetaEsfuerzo => texto in ESFUERZOS;

/** Hay texto después de la última llamada a una herramienta. */
function respondeDespuesDeConsultar(m: UIMessage) {
  const ultimaConsulta = m.parts.findLastIndex(isToolUIPart);
  return m.parts.slice(ultimaConsulta + 1).some((p) => p.type === "text" && sinLlamadasEscritas(p.text));
}

/** Los errores de nuestra ruta ya vienen en español; los de red no. */
function textoDeError(error: Error): string {
  const propio = error.message && !/^(failed|network|load failed)/i.test(error.message) && error.message.length < 300;
  return propio ? error.message : "No se pudo enviar la pregunta. Revisa tu conexión e intenta de nuevo.";
}

const INTENTOS_DETENER = 5;

const AVISO_SIN_DETENER = "No se pudo avisar a Hugo que se detuviera. Puede que termine la respuesta y quede guardada en el historial.";

/**
 * Le dice al servidor que deje de responder. Si la persona detiene apenas
 * envía, la pregunta puede no estar guardada todavía: se vuelve a intentar.
 */
async function detenerEnServidor(conversacionId: string, preguntaId: string): Promise<boolean> {
  for (let intento = 0; intento < INTENTOS_DETENER; intento++) {
    if (intento > 0) await new Promise((r) => setTimeout(r, 1000));
    try {
      if ((await detenerRespuestaCartera({ conversacionId, preguntaId })) !== "sin_pregunta") return true;
    } catch (err) {
      console.warn("chat: no se pudo detener la respuesta:", err);
    }
  }
  return false;
}

/** Una conversación del chat de cartera, en vivo. */
export function Conversacion({
  conversacionId,
  mensajesIniciales,
  activa,
  modelos,
  modelo,
  onModelo,
  esfuerzo,
  onEsfuerzo,
  pantallaCompleta,
  onTieneMensajes,
  onOcupado,
}: {
  conversacionId: string;
  mensajesIniciales: UIMessage[];
  /** La que se ve. Las demás siguen montadas solo para terminar su respuesta. */
  activa: boolean;
  modelos: OpcionModelo[];
  modelo: string | undefined;
  onModelo: (id: string) => void;
  esfuerzo: Esfuerzo;
  onEsfuerzo: (esfuerzo: Esfuerzo) => void;
  pantallaCompleta: boolean;
  onTieneMensajes: (tiene: boolean) => void;
  onOcupado: (conversacionId: string, ocupado: boolean) => void;
}) {
  const final = useRef<HTMLDivElement>(null);
  const textos = TEXTOS_CARTERA;
  // Solo los niveles que distingue el modelo elegido.
  const esfuerzos = (modelos.find((m) => m.id === modelo) ?? modelos[0])?.esfuerzos ?? [];
  const esfuerzoVigente = esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoPorDefecto(esfuerzos);
  /** Hay una pregunta enviada en esta sesión: su indicador sigue visible al responder. */
  const [preguntoAqui, setPreguntoAqui] = useState(false);

  /** Las preguntas cuya respuesta se detuvo en esta sesión, y lo que se dice al final de cada una. */
  const [detenidas, setDetenidas] = useState<Record<string, string>>({});

  const { messages, sendMessage, status, stop, error, clearError } = useChat({
    id: conversacionId,
    messages: mensajesIniciales,
    transport: new DefaultChatTransport({
      api: textos.api,
      // Solo la pregunta nueva: el servidor lee el historial de la base.
      prepareSendMessagesRequest: ({ id, messages, body }) => ({
        body: { conversacionId: id, mensaje: messages.at(-1), modelo: body?.modelo, esfuerzo: body?.esfuerzo },
      }),
    }),
  });

  const ocupado = status === "submitted" || status === "streaming";
  const ultimo = messages.at(-1);
  const ultimoAsistente = messages.findLast((m) => m.role === "assistant");
  useAutoVistaPreviaHugo(conversacionId, ultimoAsistente ? textoDe(ultimoAsistente) : null, activa);
  // Pensando hasta que llega texto después de la última consulta: un "Voy a
  // revisar el decreto" seguido de búsquedas no es todavía la respuesta.
  const pensando =
    status === "submitted" || (status === "streaming" && ultimo?.role === "assistant" && !respondeDespuesDeConsultar(ultimo));
  const ultimaPreguntaId = messages.findLast((m) => m.role === "user")?.id;
  // Lo que va haciendo en la biblioteca o la cartera antes de escribir.
  const pasos = ultimo?.role === "assistant" ? pasosDe(ultimo) : [];
  const leyo = pasos.length === 0 ? textos.sinConsultas : soloConsultoBiblioteca(ultimo) ? "Consultó la biblioteca en" : textos.leyo;

  useEffect(() => {
    if (activa) onTieneMensajes(messages.length > 0);
  }, [activa, messages.length, onTieneMensajes]);

  useEffect(() => {
    onOcupado(conversacionId, ocupado);
  }, [conversacionId, ocupado, onOcupado]);

  useEffect(() => () => onOcupado(conversacionId, false), [conversacionId, onOcupado]);

  useEffect(() => {
    if (activa) final.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [activa, messages, status]);

  const enviar = (texto: string, idModelo = modelo) => {
    const limpio = texto.trim();
    if (!limpio || ocupado) return;
    clearError();
    setPreguntoAqui(true);
    void sendMessage({ text: limpio }, { body: { modelo: idModelo, esfuerzo: esfuerzoVigente } });
  };

  const detener = async () => {
    void stop();
    if (!ultimaPreguntaId) return;
    setDetenidas((d) => ({ ...d, [ultimaPreguntaId]: AVISO_DETENIDA }));
    if (!(await detenerEnServidor(conversacionId, ultimaPreguntaId))) {
      setDetenidas((d) => ({ ...d, [ultimaPreguntaId]: AVISO_SIN_DETENER }));
    }
  };

  /** El aviso que cierra el turno del mensaje `i`, si es el último de una respuesta detenida. */
  const avisoTras = (i: number) => {
    const siguiente = messages[i + 1];
    if (siguiente ? siguiente.role !== "user" : ocupado) return null;
    const pregunta = messages.slice(0, i + 1).findLast((m) => m.role === "user");
    return (pregunta && detenidas[pregunta.id]) ?? null;
  };

  const heroVacio = messages.length === 0;
  // Abierta desde el historial con la pregunta sin respuesta guardada: Hugo
  // sigue respondiendo en el servidor (por ejemplo, tras recargar la página).
  const sinRespuestaAun = !preguntoAqui && !ocupado && !error && ultimo?.role === "user";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "scroll-sutil min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-4",
          heroVacio && "flex flex-col items-center justify-end pb-5",
        )}
      >
        <div
          className={cn(
            "min-w-0 space-y-4 wrap-anywhere",
            pantallaCompleta && !heroVacio && "mx-auto w-full max-w-4xl space-y-6 py-4",
            heroVacio && cn("w-full", pantallaCompleta && "max-w-2xl"),
          )}
        >
          {messages.length === 0 && (
            <div className="space-y-1.5 text-center">
              <h3
                className={cn(
                  "font-medium tracking-tight text-slate-900 dark:text-slate-100",
                  pantallaCompleta ? "text-2xl sm:text-3xl" : "text-xl",
                )}
              >
                ¿Por dónde empezamos?
              </h3>
            </div>
          )}

          {messages.map((m, i) => {
            const texto = textoDe(m);
            const aviso = avisoTras(i);
            const cierre = aviso && (
              <p role="status" className="text-sm text-slate-500 dark:text-slate-400">
                {aviso}
              </p>
            );
            if (m.role === "user") {
              return (
                <div key={m.id} className="space-y-4">
                  <div className="flex justify-end">
                    <p className="max-w-[85%] rounded-2xl bg-slate-100 px-3.5 py-2 text-sm whitespace-pre-wrap text-slate-900 dark:bg-white/10 dark:text-slate-100">
                      {texto}
                    </p>
                  </div>
                  {preguntoAqui && m.id === ultimaPreguntaId && (
                    <ThoughtLine
                      label={pensando && pasos.length > 0 ? `${pasos.at(-1)}…` : textos.leyendo}
                      steps={pasos}
                      doneLabel={leyo}
                      working={pensando}
                      fontSize={14}
                      className="text-slate-500 dark:text-slate-400"
                    />
                  )}
                  {cierre}
                </div>
              );
            }
            // Terminó sin escribir (por ejemplo, se cortó en medio de una búsqueda):
            // se dice en vez de dejar el turno en blanco, como queda guardado.
            if (!texto) {
              // Detenida antes de escribir: no es una falla.
              if (cierre) return <Fragment key={m.id}>{cierre}</Fragment>;
              // El turno en curso, o uno que falló y ya muestra su error abajo.
              if ((ocupado || error) && i === messages.length - 1) return null;
              return (
                <p key={m.id} className="text-sm text-slate-500 dark:text-slate-400">
                  {MENSAJE_FALLIDO}
                </p>
              );
            }
            const escribiendo = status === "streaming" && i === messages.length - 1;
            return (
              <div key={m.id} className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                <MarkdownIA isAnimating={escribiendo}>{texto}</MarkdownIA>
                {cierre}
              </div>
            );
          })}

          {sinRespuestaAun && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Hugo todavía no termina esta respuesta. Abre de nuevo la conversación en un momento para verla.
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/60 dark:text-red-200"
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
            ? "flex flex-1 flex-col items-center justify-start px-3 pt-1 pb-6"
            : cn("shrink-0 p-3", pantallaCompleta && "px-4 pt-2 pb-5"),
        )}
      >
        <div className={cn("w-full", heroVacio && pantallaCompleta && "max-w-2xl", !heroVacio && pantallaCompleta && "mx-auto max-w-4xl")}>
          <PromptBar
            width="100%"
            dictation
            background="var(--pb-tema-bg)"
            color="var(--pb-tema-ink)"
            menuBackground="var(--pb-tema-menu)"
            sparkColor="#e5533a"
            radius={22}
            className="[--pb-field-shadow:0_0_0_1px_rgb(15_23_42/0.12),0_12px_32px_rgb(15_23_42/0.08)] dark:[--pb-field-shadow:0_0_0_1px_rgb(255_255_255/0.1),0_16px_40px_rgb(0_0_0/0.45)]"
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
            onStop={() => void detener()}
            commands={textos.sugerencias}
            maxLength={MAX_CARACTERES_PREGUNTA}
            placeholder={textos.placeholder}
            ariaLabel={textos.ariaPregunta}
          />
          {heroVacio && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {textos.sugerencias.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => enviar(s.text)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:bg-white/10 dark:hover:text-white"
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
