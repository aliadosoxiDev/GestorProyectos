"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { BookmarkPlus, Check, MessagesSquare, PencilLine, ShieldAlert, ShieldCheck, Sparkles, Undo2 } from "lucide-react";
import type { CambioPerfil, EventoIdea, Hilo, MensajeHilo, RespuestaIdea } from "@/db/schema";
import { AvisoAgente, ErrorAgente } from "@/components/agente-hugo";
import { AutoRefresco } from "@/components/auto-refresco";
import { HaloHugo } from "@/components/hugo-identidad";
import { OrbeHugo } from "@/components/orbe-hugo";
import { PromptBar } from "@/components/ui/prompt-bar";
import { ThoughtLine } from "@/components/ui/thought-line";
import { usePantallaCompletaHugo } from "@/features/chat/components/cabecera-hugo";
import { ESFUERZOS, esfuerzoPorDefecto, type Esfuerzo } from "@/features/chat/schemas";
import type { OpcionModelo } from "@/features/chat/types";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { cn } from "@/lib/utils";
import { MarkdownIA } from "@/components/markdown-ia";
import { cancelarIdea, deshacerEdicion, detenerRespuestaHugo, escribirAHugo, responderPreguntasIdea, revisarIdea, solicitarIdea } from "../actions";
import { enumerar, etiquetaCambio } from "../edicion";
import {
  armarHilo,
  corridaEnHilo,
  mensajesDelHilo,
  modoCompositor,
  resumenTrabajo,
  type HiloActual,
  type IdeacionHilo,
  type ItemHilo,
  type ModoCompositor,
} from "../hilo";
import { ajusteEnCamino, mensajesPendientes, TITULO_HILO_PRINCIPAL } from "../mensajes-hilo";
import { conNota, PREGUNTA_NOTA, resolverRespuestas } from "../preguntas";
import { frasesDeTrabajo, resumenTrabajoMensaje } from "../trabajo-hilo";
import { BurbujaEquipo, CHIP, esEtiqueta, etiquetaDe, Hora, MensajeHugo } from "./piezas-hilo";
import { RespuestaEnVivo } from "./respuesta-en-vivo";
import { SelectorHilos } from "./selector-hilos";

const SUGERENCIAS = [
  "Enfocarse en la zona rural",
  "Priorizar el componente de dotación",
  "Revisar qué modalidad aplica",
] as const;

const PLACEHOLDER: Record<Exclude<ModoCompositor, "cerrado">, string> = {
  idear: "Indicaciones para la idea (opcional)",
  trabajando: "Hugo está trabajando en la idea",
  pensando: "Hugo está contestando",
  preguntas: "Responde con tus palabras o elige opciones arriba",
  preguntas_en_otro_hilo: "Hugo espera tus respuestas en otro hilo",
  revision: "Pregúntale a Hugo o dile qué cambiar",
  conversar: "Pregúntale a Hugo o dile qué cambiar",
};

/** El ideador arranca en alto, como corría antes de poder elegirlo. */
const ESFUERZO_IDEADOR: Esfuerzo = "high";
const esfuerzoInicial = (esfuerzos: readonly Esfuerzo[]) =>
  esfuerzos.includes(ESFUERZO_IDEADOR) ? ESFUERZO_IDEADOR : esfuerzoPorDefecto(esfuerzos);

/**
 * Agente ideador en el panel derecho de Hugo, como un hilo: lo que pidió el
 * equipo, lo que hizo Hugo (búsquedas, lecturas, validaciones) y lo que
 * propuso, en orden. Un solo compositor abajo: lo que se escribe idea, pide
 * ajustes o responde a Hugo según el momento.
 */
export function AgenteIdeacion({
  proyectoId,
  ideaciones,
  hilos,
  mensajes,
  usuarioId,
  editable,
  accionFormatos,
  onAprobar,
  modelos,
}: {
  proyectoId: string;
  ideaciones: IdeacionHilo[];
  /** Los hilos de ideación del proyecto: el principal primero. */
  hilos: Hilo[];
  /** Los mensajes de todos esos hilos, en orden. */
  mensajes: MensajeHilo[];
  usuarioId: string;
  editable: boolean;
  accionFormatos?: ReactNode;
  /** Acción que aprueba la idea y deja preparados los formatos de inmediato. */
  onAprobar?: (input: { ideacionId: string; comentario?: string | null }) => Promise<unknown>;
  /** Los mismos modelos que ofrece el chat, con sus niveles de esfuerzo. */
  modelos: OpcionModelo[];
}) {
  // El hilo abierto: null es el principal, que existe desde el primer envío. Un
  // id que todavía no está en `hilos` es uno nuevo que se crea al escribir.
  const principal = hilos.find((h) => h.principal);
  const [elegido, setElegido] = useState<string | null>(null);
  const abrirHilo = (id: string | null) => {
    setElegido(id);
    setElecciones({});
    setError(null);
  };
  const activoId = elegido ?? principal?.id ?? null;
  const existente = hilos.find((h) => h.id === activoId);
  const hiloNuevo = activoId !== null && !existente;
  const hilo: HiloActual = useMemo(
    () => ({ id: activoId, principal: elegido === null || Boolean(existente?.principal) }),
    [activoId, elegido, existente?.principal],
  );
  const destino = { hiloId: activoId, hiloNuevo };

  const items = useMemo(() => armarHilo({ ideaciones, mensajes, hilo, usuarioId }), [ideaciones, mensajes, hilo, usuarioId]);
  const ultima = ideaciones.at(-1);
  const delHilo = useMemo(() => mensajesDelHilo(mensajes, hilo), [mensajes, hilo]);
  const modo = modoCompositor({ ultima, mensajes: delHilo, hilo, editable });
  const pendientes = mensajesPendientes(mensajes);
  // Hugo ya anunció otra versión y la ideación todavía no existe: se sigue refrescando hasta verla.
  const lanzandoVersion = ajusteEnCamino(mensajes, ultima?.id);
  // Si Hugo trabaja en la idea desde otro hilo, aquí se avisa dónde.
  const corridaAparte = ultima && !corridaEnHilo(ultima, hilo) ? (hilos.find((h) => h.id === ultima.hiloId) ?? principal) : undefined;
  const tituloAparte = corridaAparte?.titulo ?? TITULO_HILO_PRINCIPAL;

  const [texto, setTexto] = useState("");
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  // Las respuestas a las preguntas de Hugo se ven en su sitio mientras se envían, no como burbuja aparte.
  const [respuestasEnVuelo, setRespuestasEnVuelo] = useState<RespuestaIdea[] | null>(null);
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pulso, setPulso] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoInicial(modelos[0]?.esfuerzos ?? []));
  // Solo los niveles que distingue el modelo elegido.
  const esfuerzos = (modelos.find((m) => m.id === modelo) ?? modelos[0])?.esfuerzos ?? [];
  const esfuerzoVigente = esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoInicial(esfuerzos);
  const eleccion = { modelo, esfuerzo: esfuerzoVigente };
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
  const firma = `${activoId}:${items.length}:${ultima?.estado ?? ""}:${ultima?.traza.length ?? 0}:${enviando ?? ""}`;
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [firma]);

  /** Envía y, si sale bien, limpia el compositor. Con `limpiar` en false conserva lo que se estaba escribiendo. */
  const ejecutar = (mostrar: string | null, accion: () => Promise<unknown>, limpiar = true, enVuelo: RespuestaIdea[] | null = null) => {
    setError(null);
    setEnviando(mostrar);
    setRespuestasEnVuelo(enVuelo);
    iniciar(async () => {
      try {
        await accion();
        if (limpiar) {
          setTexto("");
          setElecciones({});
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo enviar. Intenta de nuevo.");
      } finally {
        setEnviando(null);
        setRespuestasEnVuelo(null);
      }
    });
  };

  const enviar = (escrito: string) => {
    if (pendiente) return;
    const limpio = escrito.trim();
    if (modo === "idear") {
      ejecutar(limpio || "Idear con lo que hay en la ficha", () =>
        solicitarIdea({ proyectoId, indicaciones: limpio || null, ...destino, ...eleccion }),
      );
    } else if ((modo === "revision" || modo === "conversar") && ultima) {
      // Hugo decide si es una pregunta (responde) o un cambio concreto (lanza otra versión).
      if (!limpio) {
        setError(modo === "revision" ? "Escribe tu pregunta o qué cambiar, o aprueba la idea." : "Escribe tu pregunta o qué cambiar.");
        areaRef.current?.focus();
        return;
      }
      ejecutar(limpio, () => escribirAHugo({ ideacionId: ultima.id, texto: limpio, ...destino, ...eleccion }));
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
      const nota = comoRespuesta ? null : limpio || null;
      ejecutar(
        null,
        () => responderPreguntasIdea({ ideacionId: ultima.id, respuestas, nota, ...eleccion }),
        true,
        conNota(resolverRespuestas(preguntas, respuestas), nota),
      );
    }
  };

  const aprobar = () => {
    if (!ultima) return;
    const nota = texto.trim();
    ejecutar(nota ? `Apruebo la idea. ${nota}` : "Apruebo la idea", async () => {
      if (onAprobar) {
        await onAprobar({ ideacionId: ultima.id, comentario: nota || null });
      } else {
        await revisarIdea({ ideacionId: ultima.id, aprobada: true, comentario: nota || null });
      }
      requestAnimationFrame(() => {
        document.getElementById("formatos")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });
  };

  // Una respuesta sugerida va a Hugo como si se hubiera escrito, sin borrar lo que haya en el compositor.
  const conversa = modo === "revision" || modo === "conversar";
  // En pantalla completa se ve como Consultas: el hilo en una columna centrada
  // y, vacío, el compositor en el centro con la bienvenida encima.
  const completo = usePantallaCompletaHugo();
  const vacio = items.length === 0 && !enviando;
  const hero = completo && vacio && modo !== "cerrado";
  const elegirOpcion = (mensaje: string) => {
    if (!ultima || pendiente) return;
    ejecutar(mensaje, () => escribirAHugo({ ideacionId: ultima.id, texto: mensaje, ...destino, ...eleccion }), false);
  };

  const deshacer = (ideacionId: string, mensajeId: string) => {
    if (pendiente) return;
    ejecutar(null, () => deshacerEdicion({ ideacionId, mensajeId }), false);
  };

  const queHugoDecida = () => {
    if (!ultima?.preguntas) return;
    ejecutar(
      null,
      () => responderPreguntasIdea({ ideacionId: ultima.id, respuestas: [], nota: null, ...eleccion }),
      true,
      resolverRespuestas(ultima.preguntas, []),
    );
  };

  // En este hilo, Hugo está contestando el último mensaje del equipo.
  const contestando = modo === "pensando" ? delHilo.at(-1) : undefined;
  const detener = () => {
    if (pendiente) return;
    setError(null);
    if (contestando) {
      const { hiloId, id: mensajeId } = contestando;
      iniciar(async () => {
        try {
          await detenerRespuestaHugo({ hiloId, mensajeId });
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo detener la respuesta.");
        }
      });
      return;
    }
    if (!ultima) return;
    iniciar(async () => {
      try {
        await cancelarIdea({ ideacionId: ultima.id });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo detener la ideación.");
      }
    });
  };

  return (
    <div className="relative isolate flex min-h-0 flex-1 flex-col">
      {/* El halo cubre todo el panel, como en Consultas, y no solo la bienvenida. */}
      {vacio && <HaloHugo completo={completo} className={completo ? undefined : "opacity-55 dark:opacity-90"} />}
      {/* Lo que pasa en otro hilo también refresca: la ficha y la lista de hilos cambian. */}
      <AutoRefresco
        activo={modo === "trabajando" || modo === "pensando" || pendientes.length > 0 || lanzandoVersion}
        cadaMs={modo === "trabajando" || lanzandoVersion ? 3000 : 5000}
      />
      {(hilos.length > 0 || hiloNuevo) && (
        <SelectorHilos
          hilos={hilos}
          activoId={activoId}
          hiloNuevo={hiloNuevo}
          ocupados={new Set(pendientes.map((m) => m.hiloId))}
          puedeAbrir={editable && Boolean(ultima?.perfil)}
          onAbrir={(id) => abrirHilo(id === principal?.id ? null : id)}
          onNuevo={() => abrirHilo(crypto.randomUUID())}
        />
      )}
      <div
        ref={scrollRef}
        className={cn(
          "scroll-sutil min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4",
          hero && "flex flex-col items-center justify-end pb-5",
        )}
      >
        {vacio ? (
          <Bienvenida editable={editable} hiloAparte={!hilo.principal} grande={hero} />
        ) : (
          <div className={cn("min-w-0 space-y-4 wrap-anywhere", completo && "mx-auto w-full max-w-4xl space-y-6 py-4")}>
            {items.map((item) => (
              <EntradaHilo
                key={item.id}
                item={item}
                elecciones={elecciones}
                respuestasEnVuelo={respuestasEnVuelo}
                onOpcion={conversa && !pendiente ? elegirOpcion : undefined}
                onDeshacer={editable && !pendiente ? deshacer : undefined}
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
        <div
          className={cn(
            hero
              ? "flex flex-1 flex-col items-center justify-start px-3 pt-1 pb-6"
              : cn("px-3 pt-1 pb-3", completo && "px-4 pt-2 pb-5"),
          )}
        >
          {/* Vacío en pantalla completa, los atajos bajan debajo del compositor, como las sugerencias de Consultas.
              Se reordena con `order` para no volver a montar el compositor al mandar el primer mensaje. */}
          <div className={cn("flex w-full flex-col gap-2", hero && "max-w-2xl", completo && !hero && "mx-auto max-w-4xl")}>
            <div className={cn("flex flex-wrap items-center gap-1.5", hero && "order-3 justify-center pt-2")}>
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

            {corridaAparte !== undefined && (modo === "trabajando" || modo === "preguntas_en_otro_hilo") && (
              <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400", hero && "order-4 justify-center")}>
                <MessagesSquare size={12} className="shrink-0" aria-hidden />
                <span>
                  {modo === "trabajando" ? "Hugo está ideando una versión nueva" : "Hugo espera tus respuestas"} en «{tituloAparte}».
                </span>
                <button
                  type="button"
                  onClick={() => abrirHilo(corridaAparte.principal ? null : corridaAparte.id)}
                  className="cursor-pointer font-medium text-blue-700 underline-offset-2 hover:underline dark:text-blue-300"
                >
                  Ir al hilo
                </button>
              </p>
            )}

            {error && <ErrorAgente>{error}</ErrorAgente>}

            <div className={cn(hero && "order-2")}>
              <PromptBar
                width="100%"
                dictation
                background="var(--pb-tema-bg)"
                color="var(--pb-tema-ink)"
                menuBackground="var(--pb-tema-menu)"
                sparkColor="#e5533a"
                radius={22}
                className={cn(
                  "[--pb-field-shadow:0_0_0_1px_rgb(15_23_42/0.12),0_12px_32px_rgb(15_23_42/0.08)] dark:[--pb-field-shadow:0_0_0_1px_rgb(255_255_255/0.1),0_16px_40px_rgb(0_0_0/0.45)]",
                  pulso && "[--pb-field-shadow:0_0_0_2px_rgb(96_165_250/0.7)] dark:[--pb-field-shadow:0_0_0_2px_rgb(96_165_250/0.7)]",
                )}
                value={texto}
                onValueChange={(valor) => {
                  setTexto(valor);
                  if (error) setError(null);
                }}
                inputRef={areaRef}
                onSend={(escrito) => enviar(escrito)}
                // Visible aunque haya un solo modelo: así se sabe cuál va a trabajar.
                models={modelos.map((m) => ({ key: m.id, name: m.nombre, logo: m.logo ?? undefined }))}
                defaultModel={modelo}
                onModelChange={(m) => setModelo(m.key)}
                efforts={esfuerzos.map(etiquetaDe)}
                defaultEffort={etiquetaDe(esfuerzoVigente)}
                onEffortChange={(e) => {
                  if (esEtiqueta(e)) setEsfuerzo(ESFUERZOS[e]);
                }}
                busy={modo === "trabajando" || contestando !== undefined}
                onStop={detener}
                disabled={modo === "trabajando" || modo === "pensando" || modo === "preguntas_en_otro_hilo" || pendiente}
                allowEmpty={modo === "idear" || (modo === "preguntas" && Object.keys(elecciones).length > 0)}
                // Idear lanza la investigación y el perfil completos: solo con el botón, nunca con un Enter al saludar.
                sendLabel={modo === "idear" ? "Idear" : undefined}
                enterSends={modo !== "idear"}
                maxLength={3000}
                placeholder={PLACEHOLDER[modo]}
                ariaLabel="Mensaje para el agente ideador"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Bienvenida({
  editable,
  hiloAparte,
  grande = false,
}: {
  editable: boolean;
  hiloAparte: boolean;
  /** En pantalla completa: sin orbe y con el título grande, como Consultas. */
  grande?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center", grande ? "w-full max-w-2xl space-y-1.5" : "h-full justify-center px-2")}>
      {!grande && <OrbeHugo className="size-11 shadow-[0_8px_24px_rgb(106_74_176/0.25)]" />}
      <h3
        className={cn(
          "font-medium tracking-tight text-slate-900 dark:text-slate-100",
          grande ? "text-2xl sm:text-3xl" : "mt-3 text-xl",
        )}
      >
        {hiloAparte ? "Hilo nuevo" : "Agente ideador"}
      </h3>
      <p className={cn("text-xs leading-relaxed text-slate-500 dark:text-slate-400", grande ? "max-w-md" : "mt-1.5 max-w-xs")}>
        {!editable
          ? "Este proyecto no pasó por el agente de ideación."
          : hiloAparte
            ? "Pregúntale a Hugo, pídele que busque un dato o que cambie algo puntual de la ficha. Lo que hablen queda en este hilo y todo el equipo lo ve."
            : "Investiga el territorio, arma el perfil MGA en el panel izquierdo y lo pasa por el validador. Pulsa Idear para que parta de la ficha, con indicaciones si quieres."}
      </p>
    </div>
  );
}

/** Destacado como el negrito de Markdown en las respuestas del chat. */
const DESTACADO = "font-semibold text-slate-900 dark:text-slate-50";

function EntradaHilo({
  item,
  elecciones,
  respuestasEnVuelo,
  onElegir,
  onOpcion,
  onDeshacer,
}: {
  item: ItemHilo;
  elecciones: Record<string, string>;
  /** Lo que se está enviando a las preguntas abiertas, para mostrarlo ya respondido. */
  respuestasEnVuelo: RespuestaIdea[] | null;
  onElegir?: (preguntaId: string, opcionId: string) => void;
  /** Manda a Hugo una de las respuestas que sugirió. */
  onOpcion?: (mensaje: string) => void;
  onDeshacer?: (ideacionId: string, mensajeId: string) => void;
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
          fontSize={14}
          className="text-slate-500 dark:text-slate-400"
        />
      );

    case "preguntas": {
      // Solo las preguntas abiertas toman lo que va en camino. Las ya respondidas traen lo suyo.
      const respuestas = item.respuestas ?? respuestasEnVuelo;
      return (
        <MensajeHugo>
          <p>
            {item.preguntas.length === 1
              ? "Antes de armar el perfil necesito que me aclares algo."
              : "Antes de armar el perfil necesito que me aclares unas cosas."}
          </p>
          <ol className="list-decimal space-y-4 ps-5 marker:font-semibold marker:text-slate-900 dark:marker:text-slate-50">
            {item.preguntas.map((p) => {
              const respuesta = respuestas?.find((r) => r.pregunta === p.pregunta)?.respuesta;
              return (
                <li key={p.id} className="space-y-2 ps-1">
                  <p className={DESTACADO}>{p.pregunta}</p>
                  {p.porQue && <p>{p.porQue}</p>}
                  {respuestas === null ? (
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
                    <p>
                      {respuesta ? (
                        <>
                          <span className={DESTACADO}>Respuesta del equipo:</span> {respuesta}
                        </>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Sin respuesta.</span>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          {respuestas?.some((r) => r.pregunta === PREGUNTA_NOTA) && (
            <p>
              <span className={DESTACADO}>Indicación del equipo:</span> {respuestas.find((r) => r.pregunta === PREGUNTA_NOTA)?.respuesta}
            </p>
          )}
        </MensajeHugo>
      );
    }

    case "resultado": {
      const altas = item.validacion.observaciones.filter((o) => o.severidad === "alta").length;
      return (
        <MensajeHugo>
          <p>
            Propuse <span className={DESTACADO}>{item.nombre}</span>. El perfil está en el panel izquierdo.
          </p>
          <p className="flex items-start gap-1.5">
            {item.validacion.pasa ? (
              <ShieldCheck size={15} className="mt-[3px] shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert size={15} className="mt-[3px] shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <span>
              {item.validacion.pasa
                ? "El validador la dio por buena."
                : `El validador dejó ${altas} ${altas === 1 ? "observación grave" : "observaciones graves"} tras ${item.rondas} ${item.rondas === 1 ? "versión" : "versiones"}.`}{" "}
              {item.validacion.resumen}
            </span>
          </p>
          {item.editados.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <PencilLine size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Después del dictamen cambié en la ficha {enumerar(item.editados)}. El validador no revisó esos textos.</span>
            </p>
          )}
          {item.enRevision && <p>Puedes aprobarla, preguntarme lo que quieras o decirme qué cambiar.</p>}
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
          {mensaje.trabajo && mensaje.trabajo.pasos.length > 0 && (
            <ThoughtLine
              doneLabel={resumenTrabajoMensaje(mensaje.trabajo)}
              steps={frasesDeTrabajo(mensaje.trabajo)}
              working={false}
              showTimer={false}
              defaultOpen={false}
              fontSize={14}
              className="text-slate-500 dark:text-slate-400"
            />
          )}
          <MarkdownIA>{mensaje.texto}</MarkdownIA>
          {mensaje.ajuste && (
            <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Sparkles size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Preparo otra versión con este ajuste: {mensaje.ajuste}</span>
            </p>
          )}
          {mensaje.hallazgos && mensaje.hallazgos.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <BookmarkPlus size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>
                Sumé {mensaje.hallazgos.length === 1 ? "un dato" : `${mensaje.hallazgos.length} datos`} con su fuente a la investigación de la
                idea.
              </span>
            </p>
          )}
          {mensaje.validacion && (
            <p className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              {mensaje.validacion.dictamen.pasa ? (
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert size={14} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span>
                {mensaje.validacion.dictamen.pasa ? "El validador revisó la ficha y la dio por buena." : "El validador revisó la ficha y dejó observaciones graves."}{" "}
                {mensaje.validacion.dictamen.resumen}
              </span>
            </p>
          )}
          {mensaje.edicion && mensaje.edicion.length > 0 && (
            <CambiosEnFicha
              cambios={mensaje.edicion}
              deshecha={item.deshecha}
              onDeshacer={item.deshacible && onDeshacer ? () => onDeshacer(item.ideacionId, mensaje.id) : undefined}
            />
          )}
          {item.vigente && onOpcion && mensaje.opciones && mensaje.opciones.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {mensaje.opciones.map((o) => (
                <button key={o.etiqueta} type="button" title={o.mensaje} onClick={() => onOpcion(o.mensaje)} className={CHIP}>
                  {o.etiqueta}
                </button>
              ))}
            </div>
          )}
        </MensajeHugo>
      );
    }

    case "pensando":
      return <RespuestaEnVivo ideacionId={item.ideacionId} mensajeId={item.mensajeId} />;

    case "version":
      return (
        <p className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" aria-hidden />
          <span className="max-w-[80%] truncate">
            Desde aquí, sobre la versión nueva{item.nombre ? ` «${item.nombre}»` : ""}
          </span>
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" aria-hidden />
        </p>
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

/** Lo que Hugo reescribió en la ficha con un mensaje, con el texto anterior a mano. */
function CambiosEnFicha({
  cambios,
  deshecha,
  onDeshacer,
}: {
  cambios: CambioPerfil[];
  deshecha: { en: Date; propia: boolean } | null;
  onDeshacer?: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <details className="group text-xs text-slate-500 dark:text-slate-400">
        <summary className="flex cursor-pointer list-none items-start gap-1.5 [&::-webkit-details-marker]:hidden">
          <PencilLine size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Cambié en la ficha: {cambios.map((c) => etiquetaCambio(c.campo, c.indice, c.operacion)).join(", ")}.{" "}
            <span className="text-blue-700 underline-offset-2 group-open:hidden hover:underline dark:text-blue-300">Ver antes y después</span>
          </span>
        </summary>
        <ul className="mt-2 space-y-2 pl-[18px]">
          {cambios.map((c, n) => (
            <li key={`${c.campo}-${c.indice}-${c.operacion ?? "reescribir"}-${n}`} className="space-y-0.5">
              <p className="font-medium text-slate-700 dark:text-slate-200">{etiquetaCambio(c.campo, c.indice, c.operacion)}</p>
              {c.antes && (
                <p className="text-slate-400 line-through decoration-slate-300 dark:text-slate-500 dark:decoration-slate-600">{c.antes}</p>
              )}
              {c.despues && <p className="text-slate-700 dark:text-slate-200">{c.despues}</p>}
            </li>
          ))}
        </ul>
      </details>
      {deshecha && (
        <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Undo2 size={12} className="mt-0.5 shrink-0" />
          <span className="flex flex-wrap gap-x-1.5">
            <span>{deshecha.propia ? "Deshiciste este cambio y la ficha volvió a como estaba." : "El equipo deshizo este cambio y la ficha volvió a como estaba."}</span>
            <Hora en={deshecha.en} />
          </span>
        </p>
      )}
      {onDeshacer && (
        <button
          type="button"
          onClick={onDeshacer}
          className="ml-[18px] inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-300"
        >
          <Undo2 size={12} />
          Deshacer
        </button>
      )}
    </div>
  );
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
