"use client";

import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { Check, CircleAlert, Loader2, PencilLine, Sparkles, Undo2, X } from "lucide-react";
import type { EdicionFase, FaseHilo, Hilo, MensajeFase, MensajeHilo, OpcionHilo, RespuestaIdea } from "@/db/schema";
import { AvisoAgente, ErrorAgente } from "@/components/hugo/agente-hugo";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { HaloHugo } from "@/components/hugo/hugo-identidad";
import { FuentesExpediente, useDocumentosDelExpediente } from "@/features/expediente/components/fuentes-expediente";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { useAutoVistaPreviaHugo, useVistaPreviaHugo } from "@/components/hugo/vista-previa-hugo";
import { PromptBar } from "@/components/ui/prompt-bar";
import { ThoughtLine } from "@/components/ui/thought-line";
import { usePantallaCompletaHugo } from "@/features/conversaciones/components/cabecera-hugo";
import { revisarEvaluacion } from "@/features/evaluaciones/actions";
import { revisarFormulacion } from "@/features/formulacion/actions";
import { BurbujaEquipo, CHIP, esEtiqueta, etiquetaDe, Hora, DESVANECIDO_HILO, MARGEN_COMPOSITOR, MARGEN_HILO, MensajeHugo } from "@/features/conversaciones/components/piezas-hilo";
import { BotonIrAlFinal, useSeguirHilo } from "@/features/conversaciones/components/seguir-hilo";
import { principalDelProyecto, TITULO_HILO_PRINCIPAL } from "@/features/conversaciones/hilos";
import { aprobarIdea } from "@/features/formatos/actions";
import { cancelarIdea, deshacerEdicion, detenerRespuestaHugo, responderPreguntasIdea, solicitarIdea } from "@/features/ideacion/actions";
import { EntradaHilo } from "@/features/ideacion/components/entrada-hilo";
import { ideacionReintentable } from "@/features/ideacion/domain/estados";
import { avisoExpedienteAMedias, type LecturaExpediente } from "@/features/ideacion/domain/lectura";
import { conNota, resolverRespuestas } from "@/features/ideacion/domain/preguntas";
import { corridaEnHilo, type IdeacionHilo } from "@/features/ideacion/hilo";
import { ajusteEnCamino, mensajesPendientes } from "@/features/ideacion/mensajes-hilo";
import { SelectorHilos } from "@/features/conversaciones/components/selector-hilos";
import { pesos, porcentaje } from "@/features/presupuesto/domain/pesos";
import { AccesosEscritorio } from "@/features/proyectos/components/accesos-escritorio";
import { useEspacioProyecto, usePantallaProyecto } from "@/features/proyectos/components/espacio-proyecto";
import { LineaBloqueo } from "@/features/proyectos/components/pedirle-a-hugo";
import { enumerar } from "@/lib/formato";
import { cn } from "@/lib/utils";
import { confirmarPropuestaDeHugo, deshacerCambioDeHugo, detenerRespuestaEnFase, escribirAHugoEnFase } from "../actions";
import { accesosDelMensaje } from "../domain/accesos";
import { textoSoloAdjuntos, type AdjuntoDelMensaje } from "../domain/adjuntos";
import { COMANDOS_CHAT } from "../domain/comandos";
import { AdjuntosDelMensaje } from "./adjuntos-del-mensaje";
import { conAgregados, fuentesDelCompositor, useAdjuntos, type AdjuntoCompositor } from "./use-adjuntos";
import { etiquetaCambio } from "@/features/ideacion/domain/edicion";
import { etiquetaEdicion, NOMBRE_VEREDICTO } from "../domain/edicion";
import type { ResumenEtapa, RevisionEtapa } from "../etapa";
import { NOMBRE_AGENTE, NOMBRE_FASE } from "../domain/fases";
import { armarHiloProyecto, contestandoEnHilo, mensajesDeHiloFase, modoDelChat, propuestaVigente, sePuedeEscribir, type ItemHiloFase, type ModoChat } from "../hilo";
import { accionEnCamino, pendientesFase } from "../mensajes";
import type { CorreccionPropuesta } from "../schemas";
import { codigoConError, codigoDePasos } from "@/features/conversaciones/components/codigo-hugo";
import { frasesDeTrabajoFase, resumenTrabajoFase } from "../trabajo";
import { RespuestaEnVivoFase } from "./respuesta-en-vivo-fase";
import { AvisosIdeacion, BotonesIdeacion, NotasDeIdea, sumarSugerencia } from "./controles-ideacion";
import { TarjetaPropuesta } from "./tarjeta-propuesta";
import { ESFUERZOS, esfuerzoPorDefecto, type Esfuerzo, type OpcionModelo } from "@/lib/esfuerzos";

const BIENVENIDA: Record<FaseHilo, string> = {
  ideacion:
    "Pregúntale a Hugo por el expediente o la norma, o pídele que arme la idea. Investiga el territorio, arma el perfil MGA en la carpeta Idea y lo pasa por el validador. Después cambias la ficha desde aquí.",
  estructuracion:
    "Pregúntale a Hugo qué falta en el expediente, por qué un requisito no cumple o cómo quedó el presupuesto. Pídele que evalúe el expediente, que arme el presupuesto o que corrija un requisito que el evaluador leyó mal, y lo hace desde aquí.",
  formulacion:
    "Pregúntale a Hugo por un capítulo, por las observaciones del validador o por los datos que faltan. Pídele un cambio puntual en un capítulo, que puedes deshacer, o una versión nueva del documento.",
};

/** Fuera de la etapa del hilo el compositor sigue abierto: Hugo tiene todo el proyecto y todas sus herramientas. */
const BIENVENIDA_OTRA_ETAPA =
  "El proyecto no está en esta etapa, pero Hugo tiene todo el proyecto a mano. Pregúntale o pídele un cambio, sea de esta etapa o de otra, y lo hace desde aquí.";

const BIENVENIDA_CERRADO = "El proyecto ya está listo o radicado. Hugo contesta lo que le preguntes, pero no cambia nada desde el chat.";

const COMANDOS = [...COMANDOS_CHAT];

const PLACEHOLDER: Record<FaseHilo, string> = {
  ideacion: "Pregúntale a Hugo o dile qué cambiar",
  estructuracion: "Pregúntale a Hugo o pídele que evalúe o arme el presupuesto",
  formulacion: "Pregúntale a Hugo o pídele cambios al documento",
};

const TEXTO_APROBAR: Record<RevisionEtapa["tipo"], string> = {
  idea: "Aprobar idea",
  evaluacion: "Aprobar y pasar a formulación",
  formulacion: "Aprobar documento",
};

/** Lo que dice el compositor cuando no espera un mensaje cualquiera. */
const PLACEHOLDER_MODO: Partial<Record<ModoChat, string>> = {
  idear: "Pregúntale a Hugo, o escribe indicaciones y pulsa Idear",
  trabajando: "Hugo está trabajando en la idea",
  pensando: "Hugo está contestando",
  preguntas: "Responde con tus palabras o elige opciones arriba",
  preguntas_en_otro_hilo: "Hugo espera tus respuestas en otro chat",
};

/** En Ideación arranca en alto, que es como trabaja el ideador. En las demás etapas, el del modelo. */
const esfuerzoInicial = (fase: FaseHilo, esfuerzos: readonly Esfuerzo[]): Esfuerzo =>
  fase === "ideacion" && esfuerzos.includes("high") ? "high" : esfuerzoPorDefecto(esfuerzos);

/**
 * El chat del proyecto con Hugo, el mismo en todas las etapas: lo que pidió el
 * equipo, lo que leyó y buscó Hugo y lo que contestó o lanzó, en orden. Un solo
 * compositor abajo, con el estado de la etapa encima y la decisión (aprobar o
 * rechazar) a la mano cuando toca. En Ideación muestra además las corridas de
 * la idea y las preguntas de Hugo, y deja lanzarla con el botón Idear.
 */
export function AgenteFase({
  proyectoId,
  fase,
  hilos,
  mensajes,
  adjuntosEnviados,
  conDrive,
  ideaciones,
  mensajesIdea,
  usuarioId,
  deLaEtapa,
  cerrado,
  modelos,
  etapa,
  expediente,
  accionFormatos,
}: {
  proyectoId: string;
  fase: FaseHilo;
  /** Los hilos del proyecto, de todas sus etapas. */
  hilos: Hilo[];
  /** Lo escrito en esos hilos, en orden, menos lo de Ideación de antes del chat común. */
  mensajes: MensajeFase[];
  /** Los archivos que se mostraron a Hugo en esos hilos, fuera del expediente. */
  adjuntosEnviados: AdjuntoDelMensaje[];
  /** El selector de Google Drive está configurado. */
  conDrive: boolean;
  /** Las corridas de la idea, y lo que se habló en Ideación antes del chat común. */
  ideaciones: IdeacionHilo[];
  mensajesIdea: MensajeHilo[];
  usuarioId: string;
  /** El proyecto está en la etapa de este agente: recibe los pedidos de **Pedirle a Hugo**. */
  deLaEtapa: boolean;
  /** El proyecto está listo o radicado: Hugo contesta, pero nada se cambia ni se deshace. */
  cerrado: boolean;
  modelos: OpcionModelo[];
  etapa: ResumenEtapa;
  /** Cuántos documentos del expediente ya se pueden leer: Hugo los necesita para idear. */
  expediente: LecturaExpediente;
  /** En Ideación, con la idea aprobada: cómo van los formatos. */
  accionFormatos?: ReactNode;
}) {
  // Un solo Hugo en todo el proyecto: el chat principal sigue siendo el mismo al cambiar de etapa.
  const principal = principalDelProyecto(hilos);
  const ordenados = useMemo(() => (principal ? [principal, ...hilos.filter((h) => h.id !== principal.id)] : hilos), [hilos, principal]);
  const vistaPrevia = useVistaPreviaHugo();
  const pantalla = usePantallaProyecto();
  const [elegido, setElegido] = useState<string | null>(null);
  const activoId = elegido ?? principal?.id ?? null;
  const existente = hilos.find((h) => h.id === activoId);
  const hiloNuevo = activoId !== null && !existente;
  const abrirHilo = (id: string | null) => {
    setElegido(id);
    setElecciones({});
    setError(null);
    if (vistaPrevia?.lugar === "lado") vistaPrevia.cerrar();
  };

  const faseHilo = existente?.fase ?? fase;
  // Las corridas de antes de los hilos se ven en el principal de Ideación.
  const principalIdea = existente ? existente.principal && faseHilo === "ideacion" : activoId === null;
  const hilo = useMemo(() => ({ id: activoId, principal: principalIdea }), [activoId, principalIdea]);
  const delHilo = useMemo(() => mensajesDeHiloFase(mensajes, activoId), [mensajes, activoId]);
  const ultimoTextoHugo = delHilo.findLast((m) => m.de === "hugo" && !m.error)?.texto ?? null;
  useAutoVistaPreviaHugo(activoId ?? "principal", ultimoTextoHugo);
  const items = useMemo(
    () => armarHiloProyecto({ ideaciones, mensajesIdea, mensajes, hilo, faseHilo, usuarioId }),
    [ideaciones, mensajesIdea, mensajes, hilo, faseHilo, usuarioId],
  );
  // También espera lo que se preguntó en Ideación justo antes de pasar de etapa.
  const contestando = contestandoEnHilo({ mensajesIdea, mensajes: delHilo, hilo });
  const enIdeacion = fase === "ideacion";
  const ultima = ideaciones.at(-1);
  const modo = modoDelChat({ fase, ultima, hilo, contestando: contestando !== null });
  const conversa = sePuedeEscribir(modo);
  const pendientes = [...pendientesFase(mensajes), ...mensajesPendientes(mensajesIdea)];
  // Hugo dejó lista una acción y el código todavía no la lanza: se sigue refrescando hasta verla.
  const lanzando = accionEnCamino(mensajes) || (enIdeacion && ajusteEnCamino(mensajesIdea, ultima?.id));
  const avisoExpediente = modo === "idear" ? avisoExpedienteAMedias(expediente) : null;
  // Si Hugo trabaja en la idea desde otro chat, aquí se avisa dónde.
  const corridaAparte = enIdeacion && ultima && !corridaEnHilo(ultima, hilo) ? (hilos.find((h) => h.id === ultima.hiloId) ?? principal) : undefined;

  const [texto, setTexto] = useState("");
  // Optimista: se quita en el mismo pintado en que llega el hilo actualizado. Con
  // un estado normal, el hilo quedaba vacío un instante entre lo uno y lo otro.
  const [enviando, setEnviando] = useOptimistic<string | null>(null);
  // Las respuestas a las preguntas de Hugo se ven en su sitio mientras se envían, no como burbuja aparte.
  const [respuestasEnVuelo, setRespuestasEnVuelo] = useOptimistic<RespuestaIdea[] | null>(null);
  const [elecciones, setElecciones] = useState<Record<string, string>>({});
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pulso, setPulso] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoInicial(fase, modelos[0]?.esfuerzos ?? []));
  const esfuerzos = (modelos.find((m) => m.id === modelo) ?? modelos[0])?.esfuerzos ?? [];
  const esfuerzoVigente = esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoInicial(fase, esfuerzos);
  const eleccion = { modelo, esfuerzo: esfuerzoVigente };
  // Lo que el equipo sube desde el compositor: solo para este chat, o al expediente como soporte.
  const adjuntos = useAdjuntos(proyectoId, setError, conDrive);
  const adjuntosPorMensaje = useMemo(() => Map.groupBy(adjuntosEnviados, (a) => a.mensajeId), [adjuntosEnviados]);
  const documentos = useDocumentosDelExpediente();
  const menciones = useMemo(
    () => documentos.map((d) => ({ key: d.id, name: d.nombre, icon: <IconoDocumento nombre={d.nombre} className="size-4" /> })),
    [documentos],
  );

  /** Deja un pedido en el compositor, sin mandarlo, y lo enfoca: la persona lo revisa y lo envía. */
  const escribirPedido = (entrante?: string) => {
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
  };

  // Lo que se manda con **Pedirle a Hugo** desde el artefacto llega al compositor.
  const registrarReceptor = useEspacioProyecto()?.registrarReceptorAjustes;
  useEffect(() => {
    if (!registrarReceptor || !deLaEtapa) return;
    registrarReceptor(escribirPedido);
    return () => registrarReceptor(null);
  }, [registrarReceptor, deLaEtapa]);

  // El hilo arranca al final y baja con la respuesta, salvo que la persona suba a leer.
  const { scrollRef, contenidoRef, hayMas, seguir } = useSeguirHilo(elegido ?? "principal");

  /** Envía y vacía el compositor. Si falla, lo escrito vuelve. Con `limpiar` en false conserva lo que se estaba escribiendo. */
  const ejecutar = (mostrar: string | null, accion: () => Promise<unknown>, limpiar = true, enVuelo: RespuestaIdea[] | null = null, enviados: readonly AdjuntoCompositor[] = []) => {
    const escrito = texto;
    setError(null);
    if (limpiar) setTexto("");
    adjuntos.sacar(enviados);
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
        adjuntos.devolver(enviados);
        setError(err instanceof Error ? err.message : "No se pudo enviar. Intenta de nuevo.");
      }
    });
  };

  const mandar = (mensaje: string, limpiar = true, enviados: readonly AdjuntoCompositor[] = []) => {
    if (pendiente || !conversa) return;
    const delChat = enviados.filter((a) => a.destino === "chat");
    const limpio = conAgregados(mensaje, enviados).trim() || (delChat.length > 0 ? textoSoloAdjuntos(delChat.map((a) => a.name)) : "");
    if (!limpio) {
      setError(modo === "idear" ? "Escribe tu pregunta, o pulsa Idear para que Hugo arme la idea." : "Escribe tu pregunta o lo que necesitas.");
      areaRef.current?.focus();
      return;
    }
    ejecutar(
      limpio,
      () =>
        escribirAHugoEnFase({ proyectoId, hiloId: activoId, hiloNuevo, texto: limpio, ...eleccion, pantalla, adjuntos: delChat.map((a) => a.key) }),
      limpiar,
      null,
      enviados,
    );
  };

  const reintentar = ideacionReintentable(ultima);
  // El ideador lee lo que se habló en este chat antes de la primera idea (ver `textoConversacionPrevia`).
  const conversado =
    !ultima?.perfil &&
    items.some((i) => i.origen !== "etapa" && i.item.tipo === "mensaje" && i.item.mensaje.de === "equipo" && !i.item.mensaje.ideacionId);
  const textoIdear = texto.trim()
    ? "Idear con estas indicaciones"
    : conversado
      ? reintentar ? "Reintentar con lo conversado" : "Idear con lo conversado"
      : reintentar ? "Reintentar con las mismas indicaciones" : "Idear";

  /** Lanza la ideación con esas indicaciones. Solo con su botón: Enter le escribe a Hugo. */
  const idear = (indicaciones: string | null, limpiar = true) => {
    if (pendiente || modo !== "idear") return;
    ejecutar(
      indicaciones || "Idear con lo que hay en la ficha",
      () => solicitarIdea({ proyectoId, indicaciones: indicaciones || null, hiloId: activoId, hiloNuevo, ...eleccion }),
      limpiar,
    );
  };

  /** Responde las preguntas que Hugo hizo antes de armar el perfil, con lo elegido y lo escrito. */
  const responder = (escrito: string) => {
    if (pendiente || modo !== "preguntas" || !ultima?.preguntas) return;
    const { id: ideacionId, preguntas } = ultima;
    // El ideador no lee los archivos de un chat: esos esperan al próximo mensaje.
    const agregados = adjuntos.adjuntos.filter((a) => a.destino === "expediente");
    const limpio = conAgregados(escrito, agregados).trim();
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
    ejecutar(null, () => responderPreguntasIdea({ ideacionId, respuestas, nota, ...eleccion }), true, conNota(resolverRespuestas(preguntas, respuestas), nota), agregados);
  };

  const queHugoDecida = () => {
    if (pendiente || !ultima?.preguntas) return;
    const { id: ideacionId, preguntas } = ultima;
    ejecutar(null, () => responderPreguntasIdea({ ideacionId, respuestas: [], nota: null, ...eleccion }), true, resolverRespuestas(preguntas, []));
  };

  const elegirRespuesta = (preguntaId: string, opcionId: string) =>
    setElecciones(({ [preguntaId]: anterior, ...resto }) => (anterior === opcionId ? resto : { ...resto, [preguntaId]: opcionId }));

  const elegirOpcion = ({ mensaje, accion }: OpcionHilo) => (accion === "idear" ? idear(mensaje, false) : mandar(mensaje, false));

  const decidir = (aprobada: boolean) => {
    const { revision } = etapa;
    if (!revision || pendiente) return;
    const nota = texto.trim() || null;
    const mostrar = aprobada ? `Apruebo${nota ? `. ${nota}` : ""}` : `Rechazo la evaluación${nota ? `. ${nota}` : ""}`;
    ejecutar(mostrar, async () => {
      if (revision.tipo === "idea") return aprobarIdea({ ideacionId: revision.id, comentario: nota });
      if (revision.tipo === "evaluacion") return revisarEvaluacion({ evaluacionId: revision.id, aprobada, comentario: nota });
      const resultado = await revisarFormulacion({ formulacionId: revision.id, aprobada: true, edicionRevisada: revision.edicion, comentario: nota });
      if (resultado?.error) throw new Error(resultado.error);
    });
  };

  /** Confirma la propuesta de Hugo: se lanza con quien confirmó como responsable. Conserva lo que se estaba escribiendo. */
  const [confirmando, setConfirmando] = useOptimistic<string | null>(null);
  const confirmar = (mensajeId: string, correcciones: CorreccionPropuesta[]) => {
    if (pendiente) return;
    ejecutar(
      null,
      async () => {
        setConfirmando(mensajeId);
        const resultado = await confirmarPropuestaDeHugo({ proyectoId, mensajeId, correcciones, ...eleccion });
        if (resultado?.error) throw new Error(resultado.error);
      },
      false,
    );
  };

  /** Devuelve a como estaba lo que Hugo cambió con una respuesta. Conserva lo que se estaba escribiendo. */
  const deshacer = (mensajeId: string) => {
    if (pendiente) return;
    ejecutar(null, () => deshacerCambioDeHugo({ proyectoId, mensajeId }), false);
  };

  const detener = () => {
    if (pendiente) return;
    setError(null);
    if (modo === "trabajando" && ultima) {
      iniciar(async () => {
        try {
          await cancelarIdea({ ideacionId: ultima.id });
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se pudo detener la ideación.");
        }
      });
      return;
    }
    if (!contestando) return;
    const { hiloId, mensajeId, enIdeacion: deAntes } = contestando;
    iniciar(async () => {
      try {
        await (deAntes ? detenerRespuestaHugo : detenerRespuestaEnFase)({ hiloId, mensajeId });
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo detener la respuesta.");
      }
    });
  };

  const sinMensajes = items.length === 0 && !enviando;
  // Los atajos de la etapa sirven también en un chat que viene de otra, mientras no se haya escrito en esta.
  const estrenaEtapa = delHilo.every((m) => (m.etapa ?? faseHilo) !== fase);
  const atajos = estrenaEtapa && !enviando && modo === "conversar" ? etapa.atajos : [];
  // Mientras Hugo contesta sobre la idea puede estar cambiando la ficha: se aprueba cuando termine.
  // Con la tarjeta de Hugo a la vista, el mismo botón abajo sobra, salvo que se esté escribiendo una nota.
  const enTarjeta = texto.trim() ? null : propuestaVigente(items);
  const revision = enIdeacion && (modo !== "revision" || enTarjeta === "aprobar_idea") ? null : etapa.revision;
  // En pantalla completa el hilo va en una columna centrada
  // y, vacío, el compositor en el centro con la bienvenida encima.
  const completo = usePantallaCompletaHugo();
  const hero = completo && sinMensajes;

  return (
    <div className="relative isolate flex min-h-0 flex-1 flex-col">
      {sinMensajes && <HaloHugo completo={completo} className={completo ? undefined : "opacity-55 dark:opacity-90"} />}
      <AutoRefresco
        activo={pendientes.length > 0 || lanzando || etapa.trabajando || modo === "trabajando"}
        cadaMs={lanzando || modo === "trabajando" ? 3000 : 5000}
      />
      {/* El conteo del aviso baja solo. Va despacio: leer un expediente grande toma minutos. */}
      <AutoRefresco activo={avisoExpediente !== null && pendientes.length === 0} cadaMs={20_000} />
      <SelectorHilos
        hilos={ordenados}
        etiqueta={(h) => (h.id !== principal?.id && (h.principal || h.fase !== fase) ? NOMBRE_FASE[h.fase] : null)}
        activoId={activoId}
        hiloNuevo={hiloNuevo}
        ocupados={new Set(pendientes.map((m) => m.hiloId))}
        puedeAbrir
        onAbrir={(id) => abrirHilo(id === principal?.id ? null : id)}
        onNuevo={() => abrirHilo(crypto.randomUUID())}
      />
      <div
        ref={scrollRef}
        className={cn(
          "scroll-sutil min-h-0 flex-1 overflow-x-hidden overflow-y-auto py-4",
          MARGEN_HILO,
          !sinMensajes && "pb-14",
          hero && "flex flex-col items-center justify-end pb-5",
        )}
      >
        {sinMensajes ? (
          <Bienvenida fase={fase} deLaEtapa={deLaEtapa} cerrado={cerrado} hiloAparte={hiloNuevo} grande={hero} />
        ) : (
          <div ref={contenidoRef} className={cn("mx-auto w-full max-w-4xl min-w-0 space-y-4 wrap-anywhere", completo && "space-y-6 py-4")}>
            {items.map((entrada) => {
              if (entrada.origen === "etapa") return <CambioDeEtapa key={entrada.id} etapa={NOMBRE_FASE[entrada.etapa]} />;
              if (entrada.origen === "idea") {
                // Pasada Ideación queda como registro: sin botones para cambiar una idea ya aprobada.
                return (
                  <EntradaHilo
                    key={entrada.id}
                    item={entrada.item}
                    proyectoId={proyectoId}
                    elecciones={elecciones}
                    respuestasEnVuelo={respuestasEnVuelo}
                    onElegir={modo === "preguntas" && !pendiente ? elegirRespuesta : undefined}
                    onOpcion={enIdeacion && conversa && !pendiente ? elegirOpcion : undefined}
                    onDeshacer={
                      enIdeacion && conversa && !pendiente
                        ? (ideacionId, mensajeId) => ejecutar(null, () => deshacerEdicion({ ideacionId, mensajeId }), false)
                        : undefined
                    }
                    rutaEstructurar={enIdeacion ? `/proyectos/${proyectoId}/estructurar` : undefined}
                  />
                );
              }
              return (
                <EntradaHiloFase
                  key={entrada.id}
                  item={entrada.item}
                  proyectoId={proyectoId}
                  usuarioId={usuarioId}
                  onOpcion={conversa && !pendiente ? (m) => mandar(m, false) : undefined}
                  // La ficha es una sola: no se deshace mientras Hugo la lee para contestar en otro chat.
                  onDeshacer={!cerrado && !pendiente && conversa && !(enIdeacion && pendientes.length > 0) ? deshacer : undefined}
                  onConfirmar={conversa ? confirmar : undefined}
                  onAjustar={conversa ? escribirPedido : undefined}
                  confirmando={confirmando}
                  revisionId={etapa.revision?.id ?? null}
                  ideaAprobadaId={enIdeacion && ultima?.estado === "aprobada" ? ultima.id : null}
                  adjuntos={entrada.item.tipo === "mensaje" ? adjuntosPorMensaje.get(entrada.item.mensaje.id) : undefined}
                  cerrado={cerrado}
                />
              );
            })}
            {enviando && <BurbujaEquipo texto={enviando} etiqueta="Tú" />}
          </div>
        )}
      </div>
      <BotonIrAlFinal visible={hayMas} onClick={() => seguir("final")} />

        <div
          className={cn(
            MARGEN_COMPOSITOR,
            !sinMensajes && DESVANECIDO_HILO,
            hero
              ? "flex flex-1 flex-col items-center justify-start pt-1 pb-6"
              : cn("pt-1 pb-3", completo && "pt-2 pb-5"),
          )}
        >
          {/* Vacío en pantalla completa, lo de la etapa baja debajo del compositor.
              Se reordena con `order` para no volver a montar el compositor al mandar el primer mensaje. */}
          <div className={cn("mx-auto flex w-full flex-col gap-2", hero ? "max-w-2xl" : "max-w-[58rem]")}>
            {etapa.texto && <LineaEtapa texto={etapa.texto} trabajando={etapa.trabajando} centrada={hero} className={cn(hero && "order-4")} />}

            {(revision || atajos.length > 0 || enIdeacion) && (
              <div className={cn("flex flex-wrap items-center gap-1.5 empty:hidden", hero && "order-3 justify-center pt-2")}>
                {revision && (
                  <>
                    <button
                      type="button"
                      onClick={() => decidir(true)}
                      disabled={pendiente || revision.bloqueo !== null}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <Check size={12} />
                      {texto.trim() ? "Aprobar con esta nota" : TEXTO_APROBAR[revision.tipo]}
                    </button>
                    {revision.tipo === "evaluacion" && (
                      <button type="button" onClick={() => decidir(false)} disabled={pendiente} className={CHIP}>
                        <X size={11} />
                        Rechazar
                      </button>
                    )}
                  </>
                )}
                {enIdeacion && enTarjeta !== "idear" && (
                  <BotonesIdeacion
                    modo={modo}
                    textoIdear={textoIdear}
                    pendiente={pendiente}
                    accionFormatos={accionFormatos}
                    onIdear={() => idear(texto.trim() || (reintentar ? (ultima?.indicaciones ?? null) : null))}
                    onQueDecida={queHugoDecida}
                    onSugerencia={(s) => setTexto((prev) => sumarSugerencia(prev, s))}
                  />
                )}
                {atajos.map((a) => (
                  <button key={a.etiqueta} type="button" title={a.mensaje} disabled={pendiente} onClick={() => mandar(a.mensaje, false)} className={CHIP}>
                    <Sparkles size={11} />
                    {a.etiqueta}
                  </button>
                ))}
              </div>
            )}

            {revision?.bloqueo && (
              <LineaBloqueo
                bloqueo={revision.bloqueo}
                onPedir={escribirPedido}
                disabled={modo === "pensando" || pendiente}
                className={cn(hero && "order-3 justify-center")}
              />
            )}

            {enIdeacion && (
              <AvisosIdeacion
                modo={modo}
                otroChat={
                  corridaAparte
                    ? {
                        titulo: corridaAparte.principal ? TITULO_HILO_PRINCIPAL : corridaAparte.titulo,
                        abrir: () => abrirHilo(corridaAparte.id === principal?.id ? null : corridaAparte.id),
                      }
                    : null
                }
                avisoExpediente={avisoExpediente}
                escrito={texto}
                textoIdear={textoIdear}
                centrado={hero}
              />
            )}

            {(error ?? adjuntos.errorDrive) && <ErrorAgente>{error ?? adjuntos.errorDrive}</ErrorAgente>}

            <div className={cn(hero && "order-2")} onPointerEnter={adjuntos.alAcercarse} onFocus={adjuntos.alAcercarse}>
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
                  if (adjuntos.errorDrive) adjuntos.limpiarErrorDrive();
                }}
                inputRef={areaRef}
                onSend={(escrito) => (modo === "preguntas" ? responder(escrito) : mandar(escrito, true, adjuntos.adjuntos))}
                sources={fuentesDelCompositor({ conChat: modo !== "preguntas", conDrive, conDocumentos: menciones.length > 0 })}
                mentions={menciones}
                commands={modo === "preguntas" ? undefined : COMANDOS}
                attachments={adjuntos.adjuntos}
                onRemoveAttachment={adjuntos.quitar}
                onAttach={adjuntos.elegir}
                onPasteFiles={modo === "preguntas" ? undefined : adjuntos.pegar}
                models={modelos.map((m) => ({ key: m.id, name: m.nombre, logo: m.logo ?? undefined }))}
                defaultModel={modelo}
                onModelChange={(m) => setModelo(m.key)}
                efforts={esfuerzos.map(etiquetaDe)}
                defaultEffort={etiquetaDe(esfuerzoVigente)}
                onEffortChange={(e) => {
                  if (esEtiqueta(e)) setEsfuerzo(ESFUERZOS[e]);
                }}
                busy={contestando !== null || modo === "trabajando"}
                onStop={detener}
                disabled={!(conversa || modo === "preguntas") || pendiente}
                allowEmpty={modo === "preguntas" && Object.keys(elecciones).length > 0}
                maxLength={3000}
                placeholder={PLACEHOLDER_MODO[modo] ?? PLACEHOLDER[fase]}
                ariaLabel={`Mensaje para el ${NOMBRE_AGENTE[fase].toLowerCase()}`}
              />
            </div>
          </div>
        </div>
    </div>
  );
}

/** Dónde pasó el proyecto a otra etapa, dentro del mismo chat. */
function CambioDeEtapa({ etapa }: { etapa: string }) {
  return (
    <p className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
      <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" aria-hidden />
      <span>Desde aquí, en {etapa}</span>
      <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" aria-hidden />
    </p>
  );
}

function Bienvenida({
  fase,
  deLaEtapa,
  cerrado,
  hiloAparte,
  grande = false,
}: {
  fase: FaseHilo;
  deLaEtapa: boolean;
  cerrado: boolean;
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
        {hiloAparte ? "Chat nuevo" : NOMBRE_AGENTE[fase]}
      </h3>
      <p className={cn("text-xs leading-relaxed text-slate-500 dark:text-slate-400", grande ? "max-w-md" : "mt-1.5 max-w-xs")}>
        {cerrado ? BIENVENIDA_CERRADO : deLaEtapa ? BIENVENIDA[fase] : BIENVENIDA_OTRA_ETAPA}
      </p>
    </div>
  );
}

/** Lo que pasa ahora en la etapa, sobre el compositor. */
function LineaEtapa({
  texto,
  trabajando,
  centrada = false,
  className,
}: {
  texto: string;
  trabajando: boolean;
  centrada?: boolean;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400",
        centrada && "justify-center",
        className,
      )}
    >
      {trabajando ? (
        <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
      ) : (
        <span className="mt-[5px] size-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" aria-hidden />
      )}
      <span>{texto}</span>
    </p>
  );
}

/** Las que Hugo lanza al guardar su respuesta. Antes de las tarjetas también se lanzaban así el armado y la redacción. */
const ACCION_LANZADA: Partial<Record<NonNullable<MensajeFase["accion"]>["tipo"], { lanzada: string; lanzando: string; fallida: string }>> = {
  evaluar: {
    lanzada: "Lancé la evaluación del expediente. El resultado aparece en la carpeta Requisitos y revisión al terminar.",
    lanzando: "Lanzando la evaluación del expediente…",
    fallida: "No pude lanzar la evaluación",
  },
  armar_presupuesto: {
    lanzada: "Lancé el armado del presupuesto y el cronograma. Se ven en su carpeta al terminar.",
    lanzando: "Lanzando el armado del presupuesto…",
    fallida: "No pude lanzar el armado del presupuesto",
  },
  redactar: {
    lanzada: "Lancé la redacción del documento técnico. El PDF aparece en la carpeta Documento técnico al terminar.",
    lanzando: "Lanzando la redacción del documento técnico…",
    fallida: "No pude lanzar la redacción",
  },
};

function AccionDelMensaje({ accion }: { accion: NonNullable<MensajeFase["accion"]> }) {
  const textos = ACCION_LANZADA[accion.tipo];
  if (!textos) return null;
  if (accion.lanzada === false) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-300">
        <CircleAlert size={12} className="mt-0.5 shrink-0" />
        <span>
          {textos.fallida}: {accion.motivo ?? "ocurrió un error."}
        </span>
      </p>
    );
  }
  return (
    <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      {accion.lanzada === null ? (
        <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
      ) : (
        <Sparkles size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
      )}
      <span>{accion.lanzada === null ? textos.lanzando : textos.lanzada}</span>
    </p>
  );
}

/** De qué formulación o evaluación es un cambio. Los estimados del presupuesto no dependen de una revisión. */
const destinoDe = (e: EdicionFase) => (e.tipo === "capitulo" ? e.formulacionId : e.tipo === "requisito" ? e.evaluacionId : e.tipo === "idea" ? e.ideacionId : null);

/** Si la edición solo cambió el nombre de esa idea. */
const esNombreDe = (e: EdicionFase, ideacionId: string | null) =>
  e.tipo === "idea" && e.ideacionId === ideacionId && e.cambios.every((c) => c.campo === "nombre");

/** Un estimado como lo lee el equipo: en pesos, en porcentaje o como número, según la cifra. */
/** Una cifra del presupuesto como se lee en la tabla: pesos, porcentaje o cantidad. */
function formatoCifra(campo: string, valor: number): string {
  if (campo === "equipo_administracion" || campo === "equipo_utilidad") return porcentaje(valor);
  if (campo === "partida_cantidad" || campo === "integrante_meses" || campo === "fiducia_meses" || campo === "equipo_factor") {
    return valor.toLocaleString("es-CO", { maximumFractionDigits: 2 });
  }
  return pesos(valor);
}

/** Lo que Hugo cambió en su sitio con un mensaje, con el antes y el después a mano y el botón para deshacerlo. */
function CambiosDeHugo({
  ediciones,
  deshecha,
  onDeshacer,
}: {
  ediciones: EdicionFase[];
  deshecha: { en: Date; propia: boolean } | null;
  onDeshacer?: () => void;
}) {
  // De la ficha se dice qué campos cambiaron: es lo que el equipo busca en ella.
  const resumen = ediciones.map((e) =>
    e.tipo === "idea" ? `en la ficha: ${enumerar([...new Set(e.cambios.map((c) => etiquetaCambio(c.campo, c.indice, c.operacion)))])}` : etiquetaEdicion(e),
  );
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
      <details className="group min-w-0 text-xs text-slate-500 dark:text-slate-400">
        <summary className="flex cursor-pointer list-none items-start gap-1.5 [&::-webkit-details-marker]:hidden">
          <PencilLine size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            Cambié {resumen.length === 1 ? resumen[0] : `${resumen.slice(0, -1).join(", ")} y ${resumen.at(-1)}`}.{" "}
            <span className="text-blue-700 underline-offset-2 group-open:hidden hover:underline dark:text-blue-300">Ver antes y después</span>
          </span>
        </summary>
        <ul className="mt-2 space-y-2 pl-[18px]">
          {ediciones.map((e) => (
            <li key={`${e.tipo}-${e.tipo === "capitulo" ? e.capitulo : e.tipo === "requisito" ? e.codigo : e.tipo === "idea" ? e.ideacionId : e.proyectoId}`} className="space-y-1">
              <p className="font-medium text-slate-700 first-letter:uppercase dark:text-slate-200">
                {etiquetaEdicion(e)}
                {e.tipo === "requisito" && ` ${e.nombre}`}
              </p>
              {e.tipo === "modelo" ? (
                <ul className="list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                  {e.cambios.map((c, n) => (
                    <li key={n} className="first-letter:uppercase">
                      {c}
                    </li>
                  ))}
                </ul>
              ) : e.tipo === "armado" ? (
                <Fragmento antes={e.totalAntes === null ? "Sin presupuesto" : pesos(e.totalAntes)} despues={pesos(e.totalDespues)} />
              ) : e.tipo === "presupuesto" ? (
                <ul className="space-y-1">
                  {e.cifras.map((c, n) => (
                    <li key={n} className="text-slate-600 dark:text-slate-300">
                      <span className="flex flex-wrap gap-x-1.5">
                        <span className="first-letter:uppercase">{c.etiqueta}</span>
                        {c.valorAntes !== undefined && (
                          <span className="tabular-nums text-slate-400 line-through dark:text-slate-500">{formatoCifra(c.donde.campo, c.valorAntes)}</span>
                        )}
                        <span
                          className={
                            c.fuente.origen === "estimado"
                              ? "font-medium tabular-nums text-amber-700 dark:text-amber-300"
                              : "font-medium tabular-nums text-slate-800 dark:text-slate-100"
                          }
                        >
                          {formatoCifra(c.donde.campo, c.donde.valor)}
                        </span>
                      </span>
                      {c.fuente.referencia && <span className="block text-slate-400 dark:text-slate-500">{c.fuente.referencia}</span>}
                    </li>
                  ))}
                </ul>
              ) : e.tipo === "idea" ? (
                e.cambios.map((c, n) => (
                  <div key={n}>
                    <p className="text-slate-500 dark:text-slate-400">{etiquetaCambio(c.campo, c.indice, c.operacion)}</p>
                    <Fragmento antes={c.antes || null} despues={c.despues || null} />
                  </div>
                ))
              ) : e.tipo === "capitulo" ? (
                e.fragmentos.map((f, n) => <Fragmento key={n} antes={f.antes} despues={f.despues} />)
              ) : (
                <>
                  <Fragmento
                    antes={`${NOMBRE_VEREDICTO[e.antes.veredicto]}. ${e.antes.justificacion}`}
                    despues={`${NOMBRE_VEREDICTO[e.despues.veredicto]}. ${e.despues.justificacion}`}
                  />
                  {e.despues.accionRequerida && <p className="text-slate-600 dark:text-slate-300">Acción: {e.despues.accionRequerida}</p>}
                </>
              )}
            </li>
          ))}
        </ul>
      </details>
      {deshecha && (
        <p className="flex basis-full items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Undo2 size={12} className="mt-0.5 shrink-0" />
          <span className="flex flex-wrap gap-x-1.5">
            <span>{deshecha.propia ? "Deshiciste este cambio y quedó como estaba." : "El equipo deshizo este cambio y quedó como estaba."}</span>
            <Hora en={deshecha.en} />
          </span>
        </p>
      )}
      {onDeshacer && (
        <button
          type="button"
          onClick={onDeshacer}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-300"
        >
          <Undo2 size={12} />
          Deshacer
        </button>
      )}
    </div>
  );
}

function Fragmento({ antes, despues }: { antes: string | null; despues: string | null }) {
  return (
    <div className="space-y-0.5">
      {antes && <p className="text-slate-400 line-through decoration-slate-300 dark:text-slate-500 dark:decoration-slate-600">{antes}</p>}
      {despues && <p className="text-slate-700 dark:text-slate-200">{despues}</p>}
    </div>
  );
}

function EntradaHiloFase({
  item,
  proyectoId,
  usuarioId,
  onOpcion,
  onDeshacer,
  onConfirmar,
  onAjustar,
  confirmando,
  revisionId,
  ideaAprobadaId,
  adjuntos,
  cerrado,
}: {
  item: ItemHiloFase;
  proyectoId: string;
  usuarioId: string;
  onOpcion?: (mensaje: string) => void;
  onDeshacer?: (mensajeId: string) => void;
  /** Confirma la propuesta de un mensaje. Solo mientras se puede conversar. */
  onConfirmar?: (mensajeId: string, correcciones: CorreccionPropuesta[]) => void;
  onAjustar?: (texto: string) => void;
  /** El mensaje cuya propuesta se está confirmando. */
  confirmando: string | null;
  /** La formulación o la evaluación que espera revisión: solo se deshace lo que cambió en ella. */
  revisionId: string | null;
  /** La idea aprobada, mientras el proyecto siga en Ideación: de ella solo se deshace un cambio de nombre. */
  ideaAprobadaId: string | null;
  /** Los archivos que se enviaron con el mensaje, fuera del expediente. */
  adjuntos?: readonly AdjuntoDelMensaje[];
  cerrado: boolean;
}) {
  if (item.tipo === "pensando") return <RespuestaEnVivoFase hiloId={item.hiloId} mensajeId={item.mensajeId} />;
  const { mensaje } = item;
  if (mensaje.de === "equipo") {
    return (
      <div className="space-y-1.5">
        <BurbujaEquipo texto={mensaje.texto} etiqueta={item.propio ? "Tú" : "Equipo"} en={item.en} />
        {adjuntos && <AdjuntosDelMensaje proyectoId={proyectoId} adjuntos={adjuntos} cerrado={cerrado} />}
      </div>
    );
  }
  if (mensaje.error) return <AvisoAgente tono="alerta">{mensaje.texto}</AvisoAgente>;
  return (
    <MensajeHugo>
      {mensaje.trabajo && mensaje.trabajo.pasos.length > 0 && (
        <ThoughtLine
          doneLabel={resumenTrabajoFase(mensaje.trabajo)}
          steps={frasesDeTrabajoFase(mensaje.trabajo)}
          details={codigoDePasos(mensaje.trabajo.pasos)}
          failed={codigoConError(mensaje.trabajo.pasos)}
          working={false}
          showTimer={false}
          defaultOpen={false}
          fontSize={14}
          className="text-slate-500 dark:text-slate-400"
        />
      )}
      <MarkdownIA>{mensaje.texto}</MarkdownIA>
      <FuentesExpediente texto={mensaje.texto} />
      {mensaje.edicion && mensaje.edicion.length > 0 && (
        <CambiosDeHugo
          ediciones={mensaje.edicion}
          deshecha={mensaje.deshecha ? { en: new Date(mensaje.deshecha.en), propia: mensaje.deshecha.por === usuarioId } : null}
          onDeshacer={
            onDeshacer && !mensaje.deshecha && mensaje.edicion.every((e) => e.tipo === "armado" || e.tipo === "presupuesto" || e.tipo === "modelo" || destinoDe(e) === revisionId || esNombreDe(e, ideaAprobadaId)) ? () => onDeshacer(mensaje.id) : undefined
          }
        />
      )}
      <NotasDeIdea mensaje={mensaje} />
      {mensaje.accion &&
        (mensaje.accion.confirmacion === undefined ? (
          <AccionDelMensaje accion={mensaje.accion} />
        ) : (
          <TarjetaPropuesta
            accion={mensaje.accion}
            usuarioId={usuarioId}
            onConfirmar={item.vigente && onConfirmar ? (correcciones) => onConfirmar(mensaje.id, correcciones) : undefined}
            onAjustar={item.vigente ? onAjustar : undefined}
            confirmando={confirmando === mensaje.id}
            ocupado={confirmando !== null}
          />
        ))}
      <AccesosEscritorio proyectoId={proyectoId} lugares={accesosDelMensaje(mensaje)} />
      {item.vigente && !mensaje.deshecha && onOpcion && mensaje.opciones && mensaje.opciones.length > 0 && (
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
