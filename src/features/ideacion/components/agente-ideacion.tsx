"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { ArrowUp, Check, Loader2, ShieldAlert, ShieldCheck, Sparkles, Square } from "lucide-react";
import type { EventoIdea } from "@/db/schema";
import { AvisoAgente, ErrorAgente } from "@/components/agente-hugo";
import { AutoRefresco } from "@/components/auto-refresco";
import { CLASE_COMPOSITOR_HUGO, HaloHugo } from "@/components/hugo-identidad";
import { OrbeHugo } from "@/components/orbe-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { cn } from "@/lib/utils";
import { MarkdownIA } from "@/components/markdown-ia";
import { cancelarIdea, escribirAHugo, responderPreguntasIdea, revisarIdea, solicitarIdea } from "../actions";
import { armarHilo, modoCompositor, resumenTrabajo, type IdeacionHilo, type ItemHilo, type ModoCompositor } from "../hilo";
import { PREGUNTA_NOTA } from "../preguntas";

const SUGERENCIAS = [
  "Enfocarse en la zona rural",
  "Priorizar el componente de dotación",
  "Revisar qué modalidad aplica",
] as const;

const PLACEHOLDER: Record<Exclude<ModoCompositor, "cerrado">, string> = {
  idear: "Cuéntale a Hugo qué idea buscas o envía para idear con la ficha",
  trabajando: "Hugo está trabajando en la idea",
  pensando: "Hugo está contestando",
  preguntas: "Responde con tus palabras o elige opciones arriba",
  revision: "Pregúntale a Hugo o dile qué cambiar",
  conversar: "Pregúntale a Hugo o dile qué cambiar",
};

const CHIP =
  "inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-500/15 dark:hover:text-blue-300";

/**
 * Agente ideador en el panel derecho de Hugo, como un hilo: lo que pidió el
 * equipo, lo que hizo Hugo (búsquedas, lecturas, validaciones) y lo que
 * propuso, en orden. Un solo compositor abajo: lo que se escribe idea, pide
 * ajustes o responde a Hugo según el momento.
 */
export function AgenteIdeacion({
  proyectoId,
  ideaciones,
  usuarioId,
  editable,
  accionFormatos,
}: {
  proyectoId: string;
  ideaciones: IdeacionHilo[];
  usuarioId: string;
  editable: boolean;
  accionFormatos?: ReactNode;
}) {
  const items = useMemo(() => armarHilo(ideaciones, usuarioId), [ideaciones, usuarioId]);
  const ultima = ideaciones.at(-1);
  const modo = modoCompositor(ultima, editable);

  const [texto, setTexto] = useState("");
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pulso, setPulso] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Lo que se envía desde el perfil de la izquierda o desde Consultas llega al compositor.
  const registrarReceptor = useEspacioProyecto()?.registrarReceptorAjustes;
  useEffect(() => {
    if (!registrarReceptor || !editable) return;
    registrarReceptor((entrante) => {
      setError(null);
      const limpio = entrante?.trim();
      if (limpio) {
        setTexto((prev) => {
          if (!prev.trim()) return limpio;
          if (prev.includes(limpio)) return prev;
          return `${prev.trimEnd()}\n${limpio}`;
        });
      }
      setPulso(true);
      setTimeout(() => {
        areaRef.current?.focus();
        setPulso(false);
      }, 300);
    });
    return () => registrarReceptor(null);
  }, [registrarReceptor, editable]);

  // El hilo arranca y sigue al final, como una conversación.
  const firma = `${items.length}:${ultima?.estado ?? ""}:${ultima?.traza.length ?? 0}:${enviando ?? ""}`;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [firma]);

  const ejecutar = (mostrar: string | null, accion: () => Promise<unknown>) => {
    setError(null);
    setEnviando(mostrar);
    iniciar(async () => {
      try {
        await accion();
        setTexto("");
        setElecciones({});
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo enviar. Intenta de nuevo.");
      } finally {
        setEnviando(null);
      }
    });
  };

  const enviar = () => {
    if (pendiente) return;
    const limpio = texto.trim();
    if (modo === "idear") {
      ejecutar(limpio || "Idear con lo que hay en la ficha", () =>
        solicitarIdea({ proyectoId, indicaciones: limpio || null }),
      );
    } else if ((modo === "revision" || modo === "conversar") && ultima) {
      // Hugo decide si es una pregunta (responde) o un cambio concreto (lanza otra versión).
      if (!limpio) {
        setError(modo === "revision" ? "Escribe tu pregunta o qué cambiar, o aprueba la idea." : "Escribe tu pregunta o qué cambiar.");
        areaRef.current?.focus();
        return;
      }
      ejecutar(limpio, () => escribirAHugo({ ideacionId: ultima.id, texto: limpio }));
    } else if (modo === "preguntas" && ultima?.preguntas) {
      const preguntas = ultima.preguntas;
      const sinElegir = preguntas.filter((p) => !elecciones[p.id]);
      if (!limpio && sinElegir.length === preguntas.length) {
        setError("Elige una opción, escribe tu respuesta o deja que Hugo decida.");
        return;
      }
      // Con una sola pregunta abierta, lo escrito es su respuesta. Si no, va como indicación aparte.
      const comoRespuesta = limpio && sinElegir.length === 1 ? sinElegir[0].id : null;
      const respuestas = [
        ...Object.entries(elecciones).map(([preguntaId, opcionId]) => ({ preguntaId, opcionId, otra: null })),
        ...(comoRespuesta ? [{ preguntaId: comoRespuesta, opcionId: null, otra: limpio }] : []),
      ];
      const resumen = [
        ...preguntas.flatMap((p) => {
          const opcion = p.opciones.find((o) => o.id === elecciones[p.id]);
          return opcion ? [opcion.texto] : [];
        }),
        ...(limpio ? [limpio] : []),
      ].join("\n");
      ejecutar(resumen, () =>
        responderPreguntasIdea({ ideacionId: ultima.id, respuestas, nota: comoRespuesta ? null : limpio || null }),
      );
    }
  };

  const aprobar = () => {
    if (!ultima) return;
    const nota = texto.trim();
    ejecutar(nota ? `Apruebo la idea. ${nota}` : "Apruebo la idea", () =>
      revisarIdea({ ideacionId: ultima.id, aprobada: true, comentario: nota || null }),
    );
  };

  const queHugoDecida = () => {
    if (!ultima) return;
    ejecutar("Que Hugo decida", () => responderPreguntasIdea({ ideacionId: ultima.id, respuestas: [], nota: null }));
  };

  const detener = () => {
    if (!ultima) return;
    setError(null);
    iniciar(async () => {
      try {
        await cancelarIdea({ ideacionId: ultima.id });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo detener la ideación.");
      }
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AutoRefresco activo={modo === "trabajando" || modo === "pensando"} cadaMs={modo === "pensando" ? 1500 : 3000} />
      <div ref={scrollRef} className="scroll-sutil min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {items.length === 0 && !enviando ? (
          <Bienvenida editable={editable} />
        ) : (
          <div className="space-y-4">
            {items.map((item) => (
              <EntradaHilo
                key={item.id}
                item={item}
                elecciones={elecciones}
                onElegir={
                  modo === "preguntas" && !pendiente
                    ? (preguntaId, opcionId) =>
                        setElecciones((prev) => {
                          const siguiente = { ...prev };
                          if (prev[preguntaId] === opcionId) delete siguiente[preguntaId];
                          else siguiente[preguntaId] = opcionId;
                          return siguiente;
                        })
                    : undefined
                }
              />
            ))}
            {enviando && <BurbujaEquipo texto={enviando} etiqueta="Tú" />}
          </div>
        )}
      </div>

      {modo === "cerrado" ? (
        <p className="border-t border-slate-200/80 px-4 py-3 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400">
          Etapa cerrada. El hilo queda como registro de lo que se pidió y lo que hizo Hugo.
        </p>
      ) : (
        <div className="space-y-2 px-3 pt-1 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {modo === "revision" && (
              <button
                type="button"
                onClick={aprobar}
                disabled={pendiente}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                <Check size={12} />
                {texto.trim() ? "Aprobar con esta nota" : "Aprobar idea"}
              </button>
            )}
            {modo === "preguntas" && (
              <button type="button" onClick={queHugoDecida} disabled={pendiente} className={CHIP}>
                <Sparkles size={11} />
                Que Hugo decida
              </button>
            )}
            {modo === "idear" &&
              SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={pendiente}
                  onClick={() =>
                    setTexto((prev) => {
                      const base = prev.trim();
                      if (!base) return s;
                      if (base.toLowerCase().includes(s.toLowerCase())) return prev;
                      return `${base}. ${s}`;
                    })
                  }
                  className={CHIP}
                >
                  + {s}
                </button>
              ))}
            {modo === "conversar" && accionFormatos}
          </div>

          {error && <ErrorAgente>{error}</ErrorAgente>}

          <div className={cn(CLASE_COMPOSITOR_HUGO, "flex items-end gap-2 px-3.5 py-2", pulso && "ring-2 ring-blue-400/70")}>
            <textarea
              ref={areaRef}
              value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  enviar();
                }
              }}
              placeholder={PLACEHOLDER[modo]}
              aria-label="Mensaje para el agente ideador"
              rows={1}
              maxLength={3000}
              disabled={modo === "trabajando" || modo === "pensando" || pendiente}
              className="field-sizing-content max-h-40 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {modo === "trabajando" ? (
              <button
                type="button"
                onClick={detener}
                disabled={pendiente}
                aria-label="Detener ideación"
                title="Detener ideación"
                className="mb-0.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-slate-900 text-white transition-opacity hover:opacity-85 disabled:opacity-60 dark:bg-white dark:text-slate-900"
              >
                {pendiente ? <Loader2 size={14} className="animate-spin" /> : <Square size={11} className="fill-current" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={enviar}
                disabled={pendiente || modo === "pensando"}
                aria-label="Enviar a Hugo"
                title="Enviar a Hugo"
                className="boton-marca mb-0.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full disabled:opacity-60"
              >
                {pendiente ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={15} />}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Bienvenida({ editable }: { editable: boolean }) {
  return (
    <div className="relative isolate flex h-full flex-col items-center justify-center px-2 text-center">
      <HaloHugo className="opacity-55 dark:opacity-90" />
      <OrbeHugo className="size-11 shadow-[0_8px_24px_rgb(106_74_176/0.25)]" />
      <h3 className="mt-3 text-xl font-medium tracking-tight text-slate-900 dark:text-slate-100">Agente ideador</h3>
      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        {editable
          ? "Investiga el territorio, arma el perfil MGA en el panel izquierdo y lo pasa por el validador. Cuéntale qué buscas o envía para que parta de la ficha."
          : "Este proyecto no pasó por el agente de ideación."}
      </p>
    </div>
  );
}

function BurbujaEquipo({ texto, etiqueta, en }: { texto: ReactNode; etiqueta: string; en?: Date }) {
  return (
    <div className="flex flex-col items-end gap-1">
      <p className="max-w-[85%] rounded-2xl bg-slate-100 px-3.5 py-2 text-sm whitespace-pre-wrap text-slate-900 dark:bg-white/10 dark:text-slate-100">
        {texto}
      </p>
      <span className="flex gap-x-1.5 px-1 text-[10px] text-slate-400 dark:text-slate-500">
        <span>{etiqueta}</span>
        {en && <Hora en={en} />}
      </span>
    </div>
  );
}

function Hora({ en }: { en: Date }) {
  const hoy = new Date().toDateString() === en.toDateString();
  const texto = en.toLocaleString("es-CO", hoy ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <time dateTime={en.toISOString()} suppressHydrationWarning>
      {texto}
    </time>
  );
}

function MensajeHugo({ children }: { children: ReactNode }) {
  return <div className="space-y-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">{children}</div>;
}

function EntradaHilo({
  item,
  elecciones,
  onElegir,
}: {
  item: ItemHilo;
  elecciones: Record<string, string>;
  onElegir?: (preguntaId: string, opcionId: string) => void;
}) {
  switch (item.tipo) {
    case "pedido":
      return (
        <BurbujaEquipo
          texto={item.texto ?? (item.nueva ? "Volver a idear con lo que hay en la ficha" : "Idear con lo que hay en la ficha")}
          etiqueta={item.propio ? "Tú" : "Equipo"}
          en={item.en}
        />
      );

    case "trabajo":
      return (
        <ThoughtLine
          label={item.paso ? `${item.paso}…` : "Trabajando…"}
          doneLabel={resumenTrabajo(item)}
          steps={pasosDeTraza(item.eventos)}
          working={item.activo}
          showTimer={false}
          collapseOnSettle
          defaultOpen={item.activo}
          fontSize={13}
          className="text-slate-500 dark:text-slate-400"
        />
      );

    case "preguntas":
      return (
        <MensajeHugo>
          <p>
            {item.preguntas.length === 1
              ? "Antes de armar el perfil necesito que me aclares algo."
              : "Antes de armar el perfil necesito que me aclares unas cosas."}
          </p>
          <ol className="space-y-3">
            {item.preguntas.map((p) => {
              const respuesta = item.respuestas?.find((r) => r.pregunta === p.pregunta)?.respuesta;
              return (
                <li key={p.id} className="space-y-1.5">
                  <p className="font-medium text-slate-900 dark:text-slate-100">{p.pregunta}</p>
                  {p.porQue && <p className="text-xs text-slate-500 dark:text-slate-400">{p.porQue}</p>}
                  {item.respuestas === null ? (
                    <div className="flex flex-wrap gap-1.5">
                      {p.opciones.map((o) => {
                        const activa = elecciones[p.id] === o.id;
                        return (
                          <button
                            key={o.id}
                            type="button"
                            aria-pressed={activa}
                            disabled={!onElegir}
                            onClick={() => onElegir?.(p.id, o.id)}
                            className={cn(
                              "cursor-pointer rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-default",
                              activa
                                ? "border-blue-400 bg-blue-50 text-blue-950 dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-100"
                                : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200",
                            )}
                          >
                            {o.texto}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {respuesta ? `Respuesta del equipo: ${respuesta}` : "Sin respuesta."}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          {item.respuestas?.some((r) => r.pregunta === PREGUNTA_NOTA) && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Indicación del equipo: {item.respuestas.find((r) => r.pregunta === PREGUNTA_NOTA)?.respuesta}
            </p>
          )}
        </MensajeHugo>
      );

    case "resultado": {
      const altas = item.validacion.observaciones.filter((o) => o.severidad === "alta").length;
      return (
        <MensajeHugo>
          <p>
            Propuse <span className="font-medium text-slate-900 dark:text-slate-100">{item.nombre}</span>. El perfil está en el panel
            izquierdo.
          </p>
          <p className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            {item.validacion.pasa ? (
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {item.validacion.pasa
                ? "El validador la dio por buena."
                : `El validador dejó ${altas} ${altas === 1 ? "observación grave" : "observaciones graves"} tras ${item.rondas} ${item.rondas === 1 ? "versión" : "versiones"}.`}{" "}
              {item.validacion.resumen}
            </span>
          </p>
          {item.enRevision && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Puedes aprobarla, preguntarme lo que quieras o decirme qué cambiar.</p>
          )}
        </MensajeHugo>
      );
    }

    case "error":
      return (
        <AvisoAgente tono={item.detenida ? "alerta" : "error"}>
          {item.texto} Escríbeme abajo para volver a idear.
        </AvisoAgente>
      );

    case "mensaje": {
      const { mensaje } = item;
      if (mensaje.de === "equipo") {
        return <BurbujaEquipo texto={mensaje.texto} etiqueta={item.propio ? "Tú" : "Equipo"} en={item.en} />;
      }
      if (mensaje.error) return <AvisoAgente tono="alerta">{mensaje.texto}</AvisoAgente>;
      return (
        <MensajeHugo>
          <MarkdownIA>{mensaje.texto}</MarkdownIA>
          {mensaje.ajuste && (
            <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Sparkles size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Preparo otra versión con este ajuste: {mensaje.ajuste}</span>
            </p>
          )}
        </MensajeHugo>
      );
    }

    case "pensando":
      return (
        <ThoughtLine label="Hugo está contestando…" working fontSize={13} showTimer={false} className="text-slate-500 dark:text-slate-400" />
      );

    case "revision":
      return (
        <BurbujaEquipo
          texto={
            item.aprobada ? (
              <>
                <span className="font-medium">Idea aprobada.</span>
                {item.comentario && ` ${item.comentario}`}
              </>
            ) : (
              item.comentario ?? "Pidió ajustes"
            )
          }
          etiqueta={item.propio ? "Tú" : "Equipo"}
          en={item.en}
        />
      );
  }
}

/** La traza como pasos legibles para la línea de trabajo de Hugo. */
function pasosDeTraza(eventos: EventoIdea[]): string[] {
  return eventos.flatMap((e): string[] => {
    switch (e.tipo) {
      case "investigacion":
        if (e.reutilizada) {
          return [
            e.paginas.length > 0
              ? `Usó la investigación de la idea anterior (${e.paginas.length} ${e.paginas.length === 1 ? "página" : "páginas"})`
              : "Usó la investigación de la idea anterior",
          ];
        }
        return [
          ...e.consultas.map((c) => `Buscó «${c}»`),
          ...(e.paginas.length > 0 ? [`Consultó ${e.paginas.length} ${e.paginas.length === 1 ? "página" : "páginas"}`] : []),
          ...(e.hallazgos ? [] : ["No encontró datos con fuente en internet"]),
        ];
      case "lectura":
        // Lo leído se repite igual en cada versión: se cuenta en la primera.
        if (e.ronda > 1) return [];
        return [
          ...(e.documentos.length > 0 ? [`Leyó ${e.documentos.join(", ")}`] : []),
          ...(e.referencia.length > 0 ? [`Consultó en la biblioteca ${e.referencia.join(", ")}`] : []),
          ...(e.omitidos.length > 0 ? [`No alcanzó a leer ${e.omitidos.join(", ")}`] : []),
        ];
      case "preguntas":
        return [e.cantidad === 1 ? "Le planteó una pregunta al equipo" : `Le planteó ${e.cantidad} preguntas al equipo`];
      case "propuesta":
        return [e.ronda === 1 ? "Armó el perfil de la idea" : `Corrigió el perfil (versión ${e.ronda})`];
      case "validacion":
        return [
          e.pasa
            ? `El validador revisó la versión ${e.ronda} y la dio por buena`
            : `El validador revisó la versión ${e.ronda} y dejó ${e.altas} ${e.altas === 1 ? "observación grave" : "observaciones graves"}`,
        ];
    }
  });
}
