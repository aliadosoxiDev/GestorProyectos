"use client";

import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Check, Loader2, MessagesSquare, Sparkles } from "lucide-react";
import type { Hilo, MensajeHilo, OpcionHilo, RespuestaIdea } from "@/db/schema";
import { ErrorAgente } from "@/components/hugo/agente-hugo";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { HaloHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { useAutoVistaPreviaHugo, useVistaPreviaHugo } from "@/components/hugo/vista-previa-hugo";
import { PromptBar } from "@/components/ui/prompt-bar";
import { usePantallaCompletaHugo } from "@/features/conversaciones/components/cabecera-hugo";
import { useEspacioProyecto, usePantallaProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { conAdjuntos, FUENTE_ADJUNTAR, useAdjuntarAlExpediente } from "@/features/expediente/components/adjuntar-al-expediente";
import { cn } from "@/lib/utils";
import { cancelarIdea, deshacerEdicion, detenerRespuestaHugo, escribirAHugo, responderPreguntasIdea, revisarIdea, solicitarIdea } from "../actions";
import { armarHilo, corridaEnHilo, mensajesDelHilo, modoCompositor, type HiloActual, type IdeacionHilo, type ModoCompositor } from "../hilo";
import { TITULO_HILO_PRINCIPAL } from "@/features/conversaciones/hilos";
import { ajusteEnCamino, mensajesPendientes } from "@/features/ideacion/mensajes-hilo";
import { conNota, resolverRespuestas } from "../domain/preguntas";
import { BurbujaEquipo, CHIP, esEtiqueta, etiquetaDe, DESVANECIDO_HILO, MARGEN_COMPOSITOR, MARGEN_HILO } from "@/features/conversaciones/components/piezas-hilo";
import { BotonIrAlFinal, useSeguirHilo } from "@/features/conversaciones/components/seguir-hilo";
import { SelectorHilos } from "@/features/conversaciones/components/selector-hilos";
import { EntradaHilo } from "./entrada-hilo";
import { ideacionReintentable } from "../domain/estados";
import { avisoExpedienteAMedias, type LecturaExpediente } from "../domain/lectura";
import { ESFUERZOS, esfuerzoPorDefecto, type Esfuerzo, type OpcionModelo } from "@/lib/esfuerzos";

const SUGERENCIAS = [
  "Enfocarse en la zona rural",
  "Priorizar el componente de dotación",
  "Revisar qué modalidad aplica",
] as const;

const PLACEHOLDER: Record<Exclude<ModoCompositor, "cerrado">, string> = {
  idear: "Pregúntale a Hugo, o escribe indicaciones y pulsa Idear",
  trabajando: "Hugo está trabajando en la idea",
  pensando: "Hugo está contestando",
  preguntas: "Responde con tus palabras o elige opciones arriba",
  preguntas_en_otro_hilo: "Hugo espera tus respuestas en otro chat",
  revision: "Pregúntale a Hugo o dile qué cambiar",
  conversar: "Pregúntale a Hugo o dile qué cambiar",
};

/** El ideador arranca en alto, como corría antes de poder elegirlo. */
const ESFUERZO_IDEADOR: Esfuerzo = "high";
const esfuerzoInicial = (esfuerzos: readonly Esfuerzo[]) =>
  esfuerzos.includes(ESFUERZO_IDEADOR) ? ESFUERZO_IDEADOR : esfuerzoPorDefecto(esfuerzos);

/**
 * Agente ideador en el panel de Hugo, como un hilo: lo que pidió el
 * equipo, lo que hizo Hugo (búsquedas, lecturas, validaciones) y lo que
 * propuso, en orden. Un solo compositor abajo: lo que se escribe le pregunta
 * a Hugo, pide ajustes o responde sus preguntas según el momento, y antes de
 * que haya una idea el botón Idear la lanza con lo escrito como indicaciones.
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
  seguirEn,
  expediente,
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
  /** Con la ideación cerrada, el nombre de la etapa donde se sigue hablando con Hugo. */
  seguirEn?: string;
  /** Cuántos documentos del expediente ya se pueden leer. */
  expediente: LecturaExpediente;
}) {
  // El hilo abierto: null es el principal, que existe desde el primer envío. Un
  // id que todavía no está en `hilos` es uno nuevo que se crea al escribir.
  const principal = hilos.find((h) => h.principal);
  const vistaPrevia = useVistaPreviaHugo();
  const pantalla = usePantallaProyecto();
  const [elegido, setElegido] = useState<string | null>(null);
  const abrirHilo = (id: string | null) => {
    setElegido(id);
    setElecciones({});
    setError(null);
    if (vistaPrevia?.lugar === "lado") vistaPrevia.cerrar();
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
  const reintentar = ideacionReintentable(ultima);
  const delHilo = useMemo(() => mensajesDelHilo(mensajes, hilo), [mensajes, hilo]);
  const ultimoTextoHugo = delHilo.findLast((m) => m.de === "hugo" && !m.error)?.texto ?? null;
  useAutoVistaPreviaHugo(activoId ?? "principal", ultimoTextoHugo);
  const modo = modoCompositor({ ultima, mensajes: delHilo, hilo, editable });
  const pendientes = mensajesPendientes(mensajes);
  const avisoExpediente = modo === "idear" ? avisoExpedienteAMedias(expediente) : null;
  // Hugo ya anunció otra versión y la ideación todavía no existe: se sigue refrescando hasta verla.
  const lanzandoVersion = ajusteEnCamino(mensajes, ultima?.id);
  // Si Hugo trabaja en la idea desde otro hilo, aquí se avisa dónde.
  const corridaAparte = ultima && !corridaEnHilo(ultima, hilo) ? (hilos.find((h) => h.id === ultima.hiloId) ?? principal) : undefined;
  const tituloAparte = corridaAparte && !corridaAparte.principal ? corridaAparte.titulo : TITULO_HILO_PRINCIPAL;

  const [texto, setTexto] = useState("");
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  // Optimista: se quita en el mismo pintado en que llega el hilo actualizado. Con
  // un estado normal, el hilo quedaba vacío un instante entre lo uno y lo otro.
  const [enviando, setEnviando] = useOptimistic<string | null>(null);
  // Las respuestas a las preguntas de Hugo se ven en su sitio mientras se envían, no como burbuja aparte.
  const [respuestasEnVuelo, setRespuestasEnVuelo] = useOptimistic<RespuestaIdea[] | null>(null);
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Logos, fotos o soportes que el equipo adjunta desde el + del compositor: van al expediente.
  const adjuntos = useAdjuntarAlExpediente(proyectoId, setError);
  const [pulso, setPulso] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoInicial(modelos[0]?.esfuerzos ?? []));
  // Solo los niveles que distingue el modelo elegido.
  const esfuerzos = (modelos.find((m) => m.id === modelo) ?? modelos[0])?.esfuerzos ?? [];
  const esfuerzoVigente = esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoInicial(esfuerzos);
  const eleccion = { modelo, esfuerzo: esfuerzoVigente };

  // Lo que se envía desde la ficha o con **Pedirle a Hugo** llega al compositor.
  const espacio = useEspacioProyecto();
  const registrarReceptor = espacio?.registrarReceptorAjustes;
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

  // El hilo arranca al final y baja con la respuesta, salvo que la persona suba a leer.
  const { scrollRef, contenidoRef, hayMas, seguir } = useSeguirHilo(elegido ?? "principal");

  /** Envía y vacía el compositor. Si falla, lo escrito vuelve. Con `limpiar` en false conserva lo que se estaba escribiendo. */
  const ejecutar = (mostrar: string | null, accion: () => Promise<unknown>, limpiar = true, enVuelo: RespuestaIdea[] | null = null) => {
    const escrito = texto;
    setError(null);
    if (limpiar) setTexto("");
    if (mostrar) seguir("pregunta");
    else if (enVuelo) seguir("final");
    iniciar(async () => {
      setEnviando(mostrar);
      setRespuestasEnVuelo(enVuelo);
      try {
        await accion();
        // Después de un await hay que volver a entrar a la transición.
        if (limpiar) startTransition(() => setElecciones({}));
      } catch (err) {
        if (limpiar) setTexto((prev) => (prev.trim() ? `${escrito}\n${prev}` : escrito));
        setError(err instanceof Error ? err.message : "No se pudo enviar. Intenta de nuevo.");
      }
    });
  };

  /** Lanza la ideación con lo escrito como indicaciones. Solo con el botón: Enter le pregunta a Hugo. */
  const idear = () => {
    if (pendiente || modo !== "idear") return;
    const limpio = texto.trim() || (reintentar ? ultima?.indicaciones : null);
    ejecutar(limpio || "Idear con lo que hay en la ficha", () => solicitarIdea({ proyectoId, indicaciones: limpio || null, ...destino, ...eleccion }));
  };

  // El ideador lee lo que se habló en este chat antes de la primera idea (ver `textoConversacionPrevia`).
  const conversado = !ultima?.perfil && delHilo.some((m) => m.de === "equipo" && m.ideacionId === null);
  const textoIdear = texto.trim()
    ? "Idear con estas indicaciones"
    : conversado
      ? reintentar ? "Reintentar con lo conversado" : "Idear con lo conversado"
      : reintentar ? "Reintentar con las mismas indicaciones" : "Idear";

  // Sobre qué versión se le escribe a Hugo: antes de idear, ninguna.
  const sobreIdea = modo === "idear" ? null : (ultima?.id ?? null);

  const enviar = (escrito: string) => {
    if (pendiente) return;
    const limpio = escrito.trim();
    if (modo === "idear") {
      if (!limpio) {
        setError("Escribe tu pregunta, o pulsa Idear para que Hugo arme la idea.");
        areaRef.current?.focus();
        return;
      }
      ejecutar(limpio, () => escribirAHugo({ proyectoId, ideacionId: null, texto: limpio, ...destino, ...eleccion, pantalla }));
    } else if ((modo === "revision" || modo === "conversar") && ultima) {
      // Hugo decide si es una pregunta (responde) o un cambio concreto (lanza otra versión).
      if (!limpio) {
        setError(modo === "revision" ? "Escribe tu pregunta o qué cambiar, o aprueba la idea." : "Escribe tu pregunta o qué cambiar.");
        areaRef.current?.focus();
        return;
      }
      ejecutar(limpio, () => escribirAHugo({ proyectoId, ideacionId: ultima.id, texto: limpio, ...destino, ...eleccion, pantalla }));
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
    });
  };

  // Una respuesta sugerida va a Hugo como si se hubiera escrito, sin borrar lo que haya en el compositor.
  const conversa = modo === "revision" || modo === "conversar" || modo === "idear";
  // En pantalla completa el hilo va en una columna centrada
  // y, vacío, el compositor en el centro con la bienvenida encima.
  const completo = usePantallaCompletaHugo();
  const vacio = items.length === 0 && !enviando;
  const hero = completo && vacio && modo !== "cerrado";
  const elegirOpcion = ({ mensaje, accion }: OpcionHilo) => {
    if (pendiente || (sobreIdea === null && modo !== "idear")) return;
    if (accion === "idear" && modo === "idear") {
      ejecutar(mensaje, () => solicitarIdea({ proyectoId, indicaciones: mensaje, ...destino, ...eleccion }), false);
      return;
    }
    ejecutar(mensaje, () => escribirAHugo({ proyectoId, ideacionId: sobreIdea, texto: mensaje, ...destino, ...eleccion, pantalla }), false);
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
      {/* El halo cubre todo el panel y no solo la bienvenida. */}
      {vacio && <HaloHugo completo={completo} className={completo ? undefined : "opacity-55 dark:opacity-90"} />}
      {/* Lo que pasa en otro hilo también refresca: la ficha y la lista de hilos cambian. */}
      <AutoRefresco
        activo={modo === "trabajando" || modo === "pensando" || pendientes.length > 0 || lanzandoVersion}
        cadaMs={modo === "trabajando" || lanzandoVersion ? 3000 : 5000}
      />
      {/* El conteo del aviso baja solo. Va despacio: leer un expediente grande toma minutos. */}
      <AutoRefresco activo={avisoExpediente !== null && pendientes.length === 0} cadaMs={20_000} />
      <SelectorHilos
        hilos={hilos}
        activoId={activoId}
        hiloNuevo={hiloNuevo}
        ocupados={new Set(pendientes.map((m) => m.hiloId))}
        puedeAbrir={editable}
        onAbrir={(id) => abrirHilo(id === principal?.id ? null : id)}
        onNuevo={() => abrirHilo(crypto.randomUUID())}
      />
      <div
        ref={scrollRef}
        className={cn(
          "scroll-sutil min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-4",
          MARGEN_HILO,
          !vacio && modo !== "cerrado" && "pb-14",
          hero && "flex flex-col items-center justify-end pb-5",
        )}
      >
        {vacio ? (
          <Bienvenida editable={editable} hiloAparte={!hilo.principal} grande={hero} />
        ) : (
          <div ref={contenidoRef} className={cn("mx-auto w-full max-w-4xl min-w-0 space-y-4 wrap-anywhere", completo && "space-y-6 py-4")}>
            {items.map((item) => (
              <EntradaHilo
                key={item.id}
                item={item}
                proyectoId={proyectoId}
                elecciones={elecciones}
                respuestasEnVuelo={respuestasEnVuelo}
                onOpcion={conversa && !pendiente ? elegirOpcion : undefined}
                onDeshacer={editable && !pendiente ? deshacer : undefined}
                rutaEstructurar={editable ? `/proyectos/${proyectoId}/estructurar` : undefined}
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
      <BotonIrAlFinal visible={hayMas} onClick={() => seguir("final")} />

      {modo === "cerrado" ? (
        <p className={cn("border-t border-slate-200/80 py-3 text-[11px] text-slate-500 dark:border-white/10 dark:text-slate-400", MARGEN_HILO)}>
          Etapa cerrada. El chat queda como registro de lo que se pidió y lo que hizo Hugo.
          {seguirEn && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => espacio?.abrirPanelHugo()}
                className="cursor-pointer font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
              >
                Seguir con Hugo en {seguirEn}
              </button>
            </>
          )}
        </p>
      ) : (
        <div
          className={cn(
            MARGEN_COMPOSITOR,
            !vacio && DESVANECIDO_HILO,
            hero
              ? "flex flex-1 flex-col items-center justify-start pt-1 pb-6"
              : cn("pt-1 pb-3", completo && "pt-2 pb-5"),
          )}
        >
          {/* Vacío en pantalla completa, los atajos bajan debajo del compositor.
              Se reordena con `order` para no volver a montar el compositor al mandar el primer mensaje. */}
          <div className={cn("mx-auto flex w-full flex-col gap-2", hero ? "max-w-2xl" : "max-w-[58rem]")}>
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
              {modo === "idear" && (
                <button
                  type="button"
                  onClick={idear}
                  disabled={pendiente}
                  className="boton-marca inline-flex cursor-pointer items-center gap-1 px-3 py-1 text-[11px] font-semibold disabled:opacity-60"
                >
                  <Sparkles size={12} />
                  {textoIdear}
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
                  Ir al chat
                </button>
              </p>
            )}

            {avisoExpediente && (
              <p role="status" className={cn("flex items-start gap-2 px-1 text-[11px] text-slate-600 dark:text-slate-300", hero && "order-4")}>
                <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin" aria-hidden />
                {avisoExpediente}
              </p>
            )}

            {modo === "idear" && texto.trim().length > 200 && (
              <p className={cn("px-1 text-[11px] text-slate-600 dark:text-slate-300", hero && "order-4 text-center")}>
                Enviar solo le escribe a Hugo. Para armar la idea con este texto, pulsa «{textoIdear}».
              </p>
            )}

            {error && <ErrorAgente>{error}</ErrorAgente>}

            <div className={cn(hero && "order-2")}>
              {adjuntos.entrada}
              {adjuntos.subiendo && (
                <p className="mb-2 flex items-center gap-2 px-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 size={12} className="animate-spin" />
                  {adjuntos.subiendo}
                </p>
              )}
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
                onSend={(escrito, { attachments }) => enviar(conAdjuntos(escrito, attachments))}
                sources={[FUENTE_ADJUNTAR]}
                onAttach={adjuntos.adjuntar}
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
                allowEmpty={modo === "preguntas" && Object.keys(elecciones).length > 0}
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
  /** En pantalla completa: sin orbe y con el título grande. */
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
        {hiloAparte ? "Chat nuevo" : "Agente ideador"}
      </h3>
      <p className={cn("text-xs leading-relaxed text-slate-500 dark:text-slate-400", grande ? "max-w-md" : "mt-1.5 max-w-xs")}>
        {!editable
          ? "Este proyecto no pasó por el agente de ideación."
          : hiloAparte
            ? "Pregúntale a Hugo, pídele que busque un dato o que cambie algo puntual de la ficha. Lo que hablen queda en este chat y todo el equipo lo ve."
            : "Pregúntale por el expediente o la norma antes de idear. Al pulsar Idear investiga el territorio, arma el perfil MGA en la carpeta Idea y lo pasa por el validador, con lo que escribas como indicaciones."}
      </p>
    </div>
  );
}
