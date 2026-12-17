import { enlaceDocumento } from "@/features/conversaciones/documentos";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import { ArrowRightIcon, SparklesIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { ThoughtLine } from "@/components/ui/thought-line";
import type { IdEtapa } from "@/features/proyectos/domain/etapas";
import { cn } from "@/lib/utils";
import { leerPropuestaAccion, type PropuestaAccionEtapa } from "../acciones-etapa";
import { MENSAJE_FALLIDO, pasosDe, sinLlamadasEscritas, soloConsultoBiblioteca } from "../pasos";
import { MAX_CARACTERES_PREGUNTA } from "../schemas";
import { PromptBar } from "@/components/ui/prompt-bar";
import { textosDe } from "../sugerencias";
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

/** Texto de la respuesta. Los tramos entre consultas van en párrafos aparte. */
const textoDe = (m: UIMessage) =>
  m.parts
    .flatMap((p) => {
      if (isToolUIPart(p) && getToolName(p) === "generarDocumento" && p.state === "output-available") {
        const enlace = enlaceDocumento(p.output);
        return enlace ? [enlace] : [];
      }
      const texto = p.type === "text" ? sinLlamadasEscritas(p.text) : "";
      return texto ? [texto] : [];
    })
    .join("\n\n");

/** Tarjetas de acción hacia el agente de etapa propuestas durante el turno. */
function propuestasDe(m: UIMessage): PropuestaAccionEtapa[] {
  if (m.role !== "assistant") return [];
  return m.parts.flatMap((p) => {
    if (!isToolUIPart(p) || getToolName(p) !== "proponerAccionEtapa" || p.state !== "output-available") return [];
    const propuesta = leerPropuestaAccion(p.output);
    return propuesta ? [propuesta] : [];
  });
}

/** Los errores de nuestra ruta ya vienen en español; los de red no. */
function textoDeError(error: Error): string {
  const propio = error.message && !/^(failed|network|load failed)/i.test(error.message) && error.message.length < 300;
  return propio ? error.message : "No se pudo enviar la pregunta. Revisa tu conexión e intenta de nuevo.";
}

export function Conversacion({
  proyectoId,
  tieneDocumentos,
  etapa,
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
  onAplicarPropuesta,
}: {
  proyectoId: string | null;
  tieneDocumentos: boolean;
  etapa?: IdEtapa;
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
  onAplicarPropuesta?: (propuesta: PropuestaAccionEtapa) => void;
}) {
  const final = useRef<HTMLDivElement>(null);
  const textos = textosDe(proyectoId, tieneDocumentos, etapa);
  // Solo los niveles que distingue el modelo elegido.
  const esfuerzos = (modelos.find((m) => m.id === modelo) ?? modelos[0])?.esfuerzos ?? [];
  const esfuerzoVigente = esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoPorDefecto(esfuerzos);
  /** Hay una pregunta enviada en esta sesión: su indicador sigue visible al responder. */
  const [preguntoAqui, setPreguntoAqui] = useState(false);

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
                {proyectoId ? "Consultas sobre el proyecto" : "¿Por dónde empezamos?"}
              </h3>
              {proyectoId && (
                <p className="mx-auto max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {!tieneDocumentos
                    ? etapa === "ideacion"
                      ? "Pregunta sobre la idea, el territorio o la normativa. Para generar o ajustar el perfil MGA, usa la pestaña Agente ideador."
                      : "Aún no hay documentos en el expediente. Puedes consultar la ficha del proyecto o la normativa."
                    : etapa === "estructuracion"
                      ? "Consulta requisitos faltantes, vigencia de soportes o riesgos. Para evaluar o decidir, usa la pestaña Agente evaluador."
                      : etapa === "formulacion"
                        ? "Consulta el documento técnico, vacíos u observaciones. Para redactar o ajustar, usa la pestaña Agente formulador."
                        : "Consulta sobre la idea, los documentos cargados o la normativa. Para generar entregables, usa el agente de la etapa."}
                </p>
              )}
            </div>
          )}

          {messages.map((m, i) => {
            const texto = textoDe(m);
            const propuestas = propuestasDe(m);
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
                </div>
              );
            }
            // Terminó sin escribir (por ejemplo, se cortó en medio de una búsqueda):
            // se dice en vez de dejar el turno en blanco, como queda guardado.
            if (!texto && propuestas.length === 0) {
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
                {texto && <MarkdownIA isAnimating={escribiendo}>{texto}</MarkdownIA>}
                {propuestas.map((propuesta, idx) => (
                  <TarjetaAccionEtapa
                    key={`${m.id}-${idx}`}
                    propuesta={propuesta}
                    onAplicar={onAplicarPropuesta}
                  />
                ))}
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
            onStop={() => void stop()}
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

/** Tarjeta generada desde el chat para llevar una solicitud o ajuste directo al agente de la etapa. */
function TarjetaAccionEtapa({
  propuesta,
  onAplicar,
}: {
  propuesta: PropuestaAccionEtapa;
  onAplicar?: (propuesta: PropuestaAccionEtapa) => void;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-blue-200/80 bg-blue-50/55 p-3 text-xs dark:border-blue-500/25 dark:bg-blue-950/25">
      <div className="flex items-start gap-2">
        <SparklesIcon className="mt-0.5 size-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-slate-900 dark:text-slate-100">{propuesta.titulo}</p>
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">{propuesta.resumen}</p>
        </div>
      </div>
      {propuesta.indicaciones && (
        <p className="max-h-28 overflow-y-auto rounded-lg border border-blue-200/70 bg-white/85 px-2.5 py-2 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
          {propuesta.indicaciones}
        </p>
      )}
      {onAplicar && (
        <div className="flex justify-end pt-0.5">
          <button
            type="button"
            onClick={() => onAplicar(propuesta)}
            className="boton-marca inline-flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
          >
            <span>{propuesta.etiquetaBoton}</span>
            <ArrowRightIcon className="size-3" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
