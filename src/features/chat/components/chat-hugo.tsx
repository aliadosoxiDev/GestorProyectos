"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, type UIMessage } from "ai";
import { ArrowLeftIcon, HistoryIcon, Maximize2Icon, MessageSquarePlus, Minimize2Icon, PanelRightCloseIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PanelHugoProvider } from "@/components/agente-hugo";
import { HaloHugo, MarcaHugo } from "@/components/hugo-identidad";
import { MarkdownIA } from "@/components/markdown-ia";
import { Button } from "@/components/ui/button";
import { ThoughtLine } from "@/components/ui/thought-line";
import type { IdEtapa } from "@/features/proyectos/etapas";
import { cn } from "@/lib/utils";
import { abrirConversacion } from "../actions";
import { MENSAJE_FALLIDO, pasosDe, sinLlamadasEscritas, soloConsultoBiblioteca } from "../pasos";
import { ESFUERZOS, type Esfuerzo, esfuerzoPorDefecto, MAX_CARACTERES_PREGUNTA } from "../schemas";
import type { ConversacionInicial, OpcionModelo } from "../types";
import { HistorialChat } from "./historial-chat";
import { PromptBar, type PromptBarComando } from "./prompt-bar";

/** Preguntas frecuentes: botones con el chat vacío y comandos `/` en la barra. */
const SUGERENCIAS_PROYECTO = [
  { key: "resumen", name: "/resumen", description: "Resumen en cinco puntos", text: "Resume el proyecto en cinco puntos." },
  {
    key: "financiacion",
    name: "/financiacion",
    description: "Valor total y fuentes",
    text: "¿Cuál es el valor total y cómo se financia?",
  },
  {
    key: "certificados",
    name: "/certificados",
    description: "Certificados y vigencia",
    text: "¿Qué certificados trae el expediente y cuál es su vigencia?",
  },
  {
    key: "inconsistencias",
    name: "/inconsistencias",
    description: "Datos que no coinciden",
    text: "¿Hay datos que no coincidan entre documentos?",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_SIN_DOCUMENTOS = [
  {
    key: "modalidad",
    name: "/modalidad",
    description: "Modalidad y línea aplicables",
    text: "Según la necesidad y el territorio del proyecto, ¿qué modalidad y línea de inversión aplican?",
  },
  {
    key: "requisitos",
    name: "/requisitos",
    description: "Qué exige el Anexo 1",
    text: "¿Qué requisitos y soportes exige la norma para estructurar este proyecto?",
  },
  {
    key: "planteamiento",
    name: "/planteamiento",
    description: "Pulir problema y alternativa",
    text: "Ayúdame a precisar el problema central, las causas y la alternativa en la MGA.",
  },
  {
    key: "territorio",
    name: "/territorio",
    description: "Focalización ZOMAC o PDET",
    text: "Verifica si el municipio es ZOMAC o PDET y cómo se sustenta su elegibilidad.",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_ESTRUCTURACION = [
  {
    key: "faltantes",
    name: "/faltantes",
    description: "Requisitos que faltan",
    text: "¿Qué requisitos faltan o están parciales en la evaluación y qué soporte requiere cada uno?",
  },
  {
    key: "riesgos",
    name: "/riesgos",
    description: "Riesgos detectados",
    text: "Explícame los riesgos detectados en el expediente y cómo mitigarlos.",
  },
  {
    key: "certificados",
    name: "/certificados",
    description: "Certificados y vigencia",
    text: "¿Qué certificados trae el expediente y cuál es su vigencia?",
  },
  {
    key: "inconsistencias",
    name: "/inconsistencias",
    description: "Datos que no coinciden",
    text: "¿Hay datos que no coincidan entre documentos?",
  },
] satisfies PromptBarComando[];

const SUGERENCIAS_FORMULACION = [
  {
    key: "vacios",
    name: "/vacios",
    description: "Datos por confirmar",
    text: "¿Qué datos quedaron por confirmar en el documento técnico y de dónde obtenerlos?",
  },
  {
    key: "observaciones",
    name: "/observaciones",
    description: "Observaciones del validador",
    text: "Resume las observaciones del validador sobre el documento técnico y cómo resolverlas.",
  },
  {
    key: "presupuesto",
    name: "/presupuesto",
    description: "Presupuesto y fuentes",
    text: "Revisa la consistencia de valores, fuentes de financiación y presupuesto del proyecto.",
  },
  {
    key: "resumen",
    name: "/resumen",
    description: "Resumen ejecutivo",
    text: "Resume el documento técnico formulado en cinco puntos clave para revisión.",
  },
] satisfies PromptBarComando[];

const ETIQUETA_ETAPA: Record<IdEtapa, string> = {
  ideacion: "Ideación",
  estructuracion: "Estructuración",
  formulacion: "Formulación",
};

const SUGERENCIAS_CARTERA = [
  {
    key: "estado",
    name: "/estado",
    description: "Estado de la cartera",
    text: "Resume el estado de la cartera por columna del tablero.",
  },
  {
    key: "revision",
    name: "/revision",
    description: "Esperan revisión humana",
    text: "¿Qué proyectos esperan revisión humana y qué les falta a cada uno?",
  },
  {
    key: "faltantes",
    name: "/faltantes",
    description: "Requisitos que no se cumplen",
    text: "¿Qué requisitos obligatorios no cumplen los proyectos evaluados?",
  },
  {
    key: "norma",
    name: "/norma",
    description: "Qué exige la norma",
    text: "¿Qué soportes exige la norma para radicar un proyecto por Obras por Impuestos?",
  },
] satisfies PromptBarComando[];

function sugerenciasDeProyecto(etapa: IdEtapa | undefined, tieneDocumentos: boolean) {
  if (!tieneDocumentos) return SUGERENCIAS_SIN_DOCUMENTOS;
  if (etapa === "estructuracion") return SUGERENCIAS_ESTRUCTURACION;
  if (etapa === "formulacion") return SUGERENCIAS_FORMULACION;
  return SUGERENCIAS_PROYECTO;
}

/** Lo que cambia entre el chat de un proyecto y el de cartera. */
function textosDe(proyectoId: string | null, tieneDocumentos: boolean, etapa?: IdEtapa) {
  if (!proyectoId) {
    return {
      api: "/api/chat",
      sugerencias: SUGERENCIAS_CARTERA,
      // Al empezar todavía no se sabe qué va a consultar.
      leyendo: "Pensando…",
      leyo: "Consultó la biblioteca en",
      sinConsultas: "Pensó durante",
      ariaPregunta: "Pregunta sobre los proyectos",
      placeholder: "Escribe tu pregunta o / para ver sugerencias",
    };
  }
  const sugerencias = sugerenciasDeProyecto(etapa, tieneDocumentos);
  return tieneDocumentos
    ? {
        api: `/api/proyectos/${proyectoId}/chat`,
        sugerencias,
        leyendo: "Leyendo el expediente…",
        leyo: "Leyó el expediente en",
        // El expediente va en el contexto: lo leyó aunque no consultara nada más.
        sinConsultas: "Leyó el expediente en",
        ariaPregunta: "Pregunta sobre el expediente",
        placeholder:
          etapa === "formulacion"
            ? "Pregunta sobre el documento técnico o el expediente, o usa /"
            : "Escribe tu pregunta o / para ver sugerencias",
      }
    : {
        api: `/api/proyectos/${proyectoId}/chat`,
        sugerencias,
        leyendo: "Consultando el proyecto y la norma…",
        leyo: "Consultó proyecto y norma en",
        sinConsultas: "Pensó durante",
        ariaPregunta: "Pregunta sobre el proyecto o la normativa",
        placeholder: "Pregunta sobre la idea, el territorio o la norma, o usa /",
      };
}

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
      const texto = p.type === "text" ? sinLlamadasEscritas(p.text) : "";
      return texto ? [texto] : [];
    })
    .join("\n\n");

/** Los errores de nuestra ruta ya vienen en español; los de red no. */
function textoDeError(error: Error): string {
  const propio = error.message && !/^(failed|network|load failed)/i.test(error.message) && error.message.length < 300;
  return propio ? error.message : "No se pudo enviar la pregunta. Revisa tu conexión e intenta de nuevo.";
}

/**
 * Panel de Hugo. Con `proyectoId` responde sobre el proyecto (su ficha, su
 * ideación y su expediente si ya tiene documentos) y la biblioteca normativa.
 * Con null es el chat de cartera de la página de inicio, sobre todos los
 * proyectos.
 */
export function ChatHugo({
  proyectoId,
  inicial,
  tieneDocumentos = true,
  etapa,
  slotEtapa,
  modelos,
  onCerrar,
  onColapsar,
}: {
  proyectoId: string | null;
  inicial?: ConversacionInicial;
  /** Orienta las sugerencias según si ya hay documentos cargados o no. */
  tieneDocumentos?: boolean;
  /** Etapa actual del proyecto cuando el chat vive dentro de un proyecto. */
  etapa?: IdEtapa;
  /** Controles y estado propios de la etapa activa, integrados arriba del chat. */
  slotEtapa?: ReactNode;
  /** Modelos que se pueden elegir. El primero es el de por defecto. */
  modelos: OpcionModelo[];
  /** Si el panel se puede cerrar (el flotante del inicio), muestra el botón y Escape lo cierra. */
  onCerrar?: () => void;
  /** Si el panel lateral del proyecto se puede plegar, muestra el botón en la cabecera. */
  onColapsar?: () => void;
}) {
  // Conversaciones montadas: la visible y las que siguen respondiendo en
  // segundo plano. Desmontar una a media respuesta perdía el stream y el
  // indicador de lo que Hugo estaba haciendo.
  const [montadas, setMontadas] = useState<ConversacionInicial[]>(() => [
    inicial ?? { id: crypto.randomUUID(), mensajes: [] },
  ]);
  const [activaId, setActivaId] = useState(() => montadas[0]!.id);
  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(() => new Set());
  const [vista, setVista] = useState<"chat" | "historial">("chat");
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [hayMensajes, setHayMensajes] = useState(() => (inicial?.mensajes.length ?? 0) > 0);
  // Vive aquí y no en la conversación: se conserva al abrir otra o empezar una nueva.
  const [modelo, setModelo] = useState(modelos[0]?.id);
  const [esfuerzo, setEsfuerzo] = useState<Esfuerzo>(esfuerzoPorDefecto(modelos[0]?.esfuerzos ?? []));

  useEffect(() => {
    if (!pantallaCompleta && !onCerrar) return;
    const alTecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Si hay un menú de PromptBar o una tabla/diagrama en pantalla completa, Escape cierra eso primero.
      if (
        document.querySelector(
          '.prompt-bar__menu, [data-streamdown="table-fullscreen"], [data-streamdown="mermaid-fullscreen"]',
        )
      ) {
        return;
      }
      if (pantallaCompleta) setPantallaCompleta(false);
      else onCerrar?.();
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, [pantallaCompleta, onCerrar]);

  const cerrar = () => {
    setPantallaCompleta(false);
    onCerrar?.();
  };

  const alCambiarOcupado = useCallback((id: string, ocupado: boolean) => {
    setEnCurso((actual) => {
      if (actual.has(id) === ocupado) return actual;
      const siguiente = new Set(actual);
      if (ocupado) siguiente.add(id);
      else siguiente.delete(id);
      return siguiente;
    });
  }, []);

  /** Muestra `c` y desmonta las que ya no hacen falta: ni visibles ni respondiendo. */
  const activar = (c: ConversacionInicial) => {
    setMontadas((lista) => [...lista.filter((x) => x.id !== c.id && enCurso.has(x.id)), lista.find((x) => x.id === c.id) ?? c]);
    setActivaId(c.id);
    setVista("chat");
  };

  const nueva = () => {
    activar({ id: crypto.randomUUID(), mensajes: [] });
    setHayMensajes(false);
  };

  const abrir = async (id: string) => {
    // Si sigue montada (por ejemplo, respondiendo), se muestra tal cual está.
    const montada = montadas.find((c) => c.id === id);
    if (montada) {
      activar(montada);
      return;
    }
    const cargada = await abrirConversacion(proyectoId, id);
    activar(cargada);
    setHayMensajes(cargada.mensajes.length > 0);
  };

  // Hay una respuesta en curso en otra conversación: el historial lo avisa.
  const otraEnCurso = [...enCurso].some((id) => id !== activaId);

  // El agente de la etapa se ve en el chat, no en pantalla completa ni en el historial.
  const conAgente = Boolean(slotEtapa) && vista === "chat" && !pantallaCompleta;
  // Sin conversación, el agente ocupa el espacio libre y el compositor baja al pie.
  const agenteAmplio = conAgente && !hayMensajes;
  const mostrarHalo = vista === "chat" && !hayMensajes && !conAgente;

  return (
    <section
      data-chat-hugo=""
      className={cn(
        "relative isolate flex flex-col overflow-hidden bg-white text-slate-900 [--pb-tema-bg:#ffffff] [--pb-tema-ink:#0f172a] [--pb-tema-menu:#ffffff] dark:bg-[#0d0e12] dark:text-slate-100 dark:[--pb-tema-bg:#1e2027] dark:[--pb-tema-ink:#f1f5f9] dark:[--pb-tema-menu:#272a34]",
        pantallaCompleta ? "fixed inset-0 z-40 h-dvh min-h-0" : "h-full min-h-0",
      )}
      aria-label="Hugo"
    >
      <HaloHugo completo={pantallaCompleta} visible={mostrarHalo} />
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 dark:border-white/10">
        <h2 className="min-w-0">
          <MarcaHugo subtitulo={etapa ? ETIQUETA_ETAPA[etapa] : undefined} />
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            onClick={() => setVista(vista === "chat" ? "historial" : "chat")}
            aria-label={
              vista === "chat"
                ? otraEnCurso
                  ? "Ver historial. Hugo está respondiendo en otra conversación"
                  : "Ver historial"
                : "Volver a la conversación"
            }
            title={vista === "chat" ? (otraEnCurso ? "Historial. Hugo está respondiendo en otra conversación" : "Historial") : "Volver a la conversación"}
            aria-pressed={vista === "historial"}
          >
            {vista === "chat" ? <HistoryIcon /> : <ArrowLeftIcon />}
            {vista === "chat" && otraEnCurso && (
              <span
                aria-hidden
                className="absolute top-1 right-1 size-2 animate-pulse rounded-full bg-blue-600 ring-2 ring-white dark:bg-blue-400 dark:ring-[#0d0e12]"
              />
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="border border-slate-200 bg-slate-100/80 text-slate-700 hover:bg-slate-200/80 hover:text-slate-900 dark:border-white/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14 dark:hover:text-white"
            onClick={nueva}
          >
            <MessageSquarePlus />
            Nueva conversación
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            onClick={() => setPantallaCompleta((v) => !v)}
            aria-label={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
            title={pantallaCompleta ? "Salir de pantalla completa" : "Ver en pantalla completa"}
            aria-pressed={pantallaCompleta}
          >
            {pantallaCompleta ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
          {onColapsar && !pantallaCompleta && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="hidden text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={onColapsar}
              aria-label="Ocultar panel de Hugo"
              title="Ocultar panel de Hugo"
            >
              <PanelRightCloseIcon />
            </Button>
          )}
          {onCerrar && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
              onClick={cerrar}
              aria-label="Cerrar Hugo"
              title="Cerrar"
            >
              <XIcon />
            </Button>
          )}
        </div>
      </div>
      {conAgente && (
        <div
          className={cn(
            "scroll-sutil overflow-y-auto bg-slate-50/75 px-4 py-3 dark:bg-white/[0.025]",
            agenteAmplio ? "min-h-0 flex-1" : "max-h-[45%] shrink-0 border-b border-slate-200/80 dark:border-white/10",
          )}
        >
          <PanelHugoProvider conversando={hayMensajes}>{slotEtapa}</PanelHugoProvider>
        </div>
      )}
      {vista === "historial" && (
        <HistorialChat
          proyectoId={proyectoId}
          activaId={activaId}
          enCurso={enCurso}
          pantallaCompleta={pantallaCompleta}
          onAbrir={abrir}
          onBorrada={(id) => {
            setMontadas((lista) => lista.filter((c) => c.id !== id));
            if (id === activaId) nueva();
          }}
        />
      )}
      {/* Ocultas y no desmontadas: una respuesta en curso sigue llegando mientras se mira el historial u otra conversación. */}
      {montadas.map((c) => {
        const visible = vista === "chat" && c.id === activaId;
        return (
          <div key={c.id} className={visible ? cn("flex min-h-0 flex-col", !agenteAmplio && "flex-1") : "hidden"}>
            <Conversacion
              proyectoId={proyectoId}
              tieneDocumentos={tieneDocumentos}
              etapa={etapa}
              compacta={agenteAmplio}
              conversacionId={c.id}
              mensajesIniciales={c.mensajes}
              activa={c.id === activaId}
              modelos={modelos}
              modelo={modelo}
              onModelo={setModelo}
              esfuerzo={esfuerzo}
              onEsfuerzo={setEsfuerzo}
              pantallaCompleta={pantallaCompleta}
              onTieneMensajes={setHayMensajes}
              onOcupado={alCambiarOcupado}
            />
          </div>
        );
      })}
    </section>
  );
}

function Conversacion({
  proyectoId,
  tieneDocumentos,
  etapa,
  compacta,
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
  proyectoId: string | null;
  tieneDocumentos: boolean;
  etapa?: IdEtapa;
  /** El agente de la etapa ocupa el espacio libre: sin portada mientras no haya mensajes. */
  compacta: boolean;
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

  // Sin mensajes y con el agente arriba: solo el compositor y las sugerencias.
  const soloCompositor = compacta && messages.length === 0;
  const heroVacio = messages.length === 0 && !compacta;
  // Abierta desde el historial con la pregunta sin respuesta guardada: Hugo
  // sigue respondiendo en el servidor (por ejemplo, tras recargar la página).
  const sinRespuestaAun = !preguntoAqui && !ocupado && !error && ultimo?.role === "user";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "scroll-sutil min-h-0 flex-1 overflow-y-auto p-4",
          soloCompositor && "hidden",
          heroVacio && "flex flex-col items-center justify-end pb-5",
        )}
      >
        <div
          className={cn(
            "space-y-4",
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
              {proyectoId && (
                <p className="mx-auto max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {!tieneDocumentos
                    ? etapa === "ideacion"
                      ? "No necesitas documentos para conversar. Pregunta sobre la idea, el territorio o la normativa."
                      : "Aún no hay documentos en el expediente. Puedes consultar la ficha del proyecto o la normativa."
                    : etapa === "estructuracion"
                      ? "Consulta sobre requisitos faltantes, vigencia de soportes o riesgos del expediente."
                      : etapa === "formulacion"
                        ? "Consulta sobre el documento técnico, vacíos por confirmar u observaciones del validador."
                        : "Conversa con Hugo sobre la idea, los documentos cargados o la normativa."}
                </p>
              )}
            </div>
          )}

          {messages.map((m, i) => {
            const texto = textoDe(m);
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
            if (!texto) {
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
              <div key={m.id} className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                <MarkdownIA isAnimating={escribiendo}>{texto}</MarkdownIA>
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
          {(heroVacio || soloCompositor) && (
            <div className={cn("flex flex-wrap items-center justify-center gap-2", compacta ? "mt-2.5" : "mt-4")}>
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
