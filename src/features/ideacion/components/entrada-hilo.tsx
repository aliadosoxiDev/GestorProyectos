import Link from "next/link";
import { ArrowRight, BookmarkPlus, ChevronDown, PencilLine, ShieldAlert, ShieldCheck, Sparkles, Undo2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { CambioPerfil, EventoIdea, OpcionHilo, RespuestaIdea } from "@/db/schema";
import { AvisoAgente } from "@/components/hugo/agente-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import { cn } from "@/lib/utils";
import { FuentesExpediente } from "@/features/expediente/components/fuentes-expediente";
import { MarkdownIA } from "@/components/hugo/markdown-ia";
import { etiquetaCambio } from "../domain/edicion";
import { enumerar } from "@/lib/formato";
import { resumenTrabajo, type ItemHilo } from "../hilo";
import { PREGUNTA_NOTA } from "../domain/preguntas";
import { frasesDeTrabajo, resumenTrabajoMensaje } from "@/features/conversaciones/trabajo-hilo";
import { BurbujaEquipo, CHIP, Hora, MensajeHugo } from "@/features/conversaciones/components/piezas-hilo";
import { codigoConError, codigoDePasos } from "@/features/conversaciones/components/codigo-hugo";
import { AccesosEscritorio } from "@/features/proyectos/components/accesos-escritorio";
import type { UbicacionEscritorio } from "@/features/proyectos/domain/escritorio";
import { RespuestaEnVivo } from "./respuesta-en-vivo";

/** Lo que Hugo propone, cambia o valida en Ideación se ve en la ficha. */
const FICHA: UbicacionEscritorio[] = [{ carpeta: "idea", pieza: "ficha" }];

/** Destacado como el negrito de Markdown en las respuestas del chat. */
const DESTACADO = "font-semibold text-slate-900 dark:text-slate-50";

/**
 * Lo que dijo el validador, en una línea. Su resumen se despliega: si la idea
 * pasó, nadie tiene que leerlo para seguir. Con observaciones graves sale abierto.
 */
function Veredicto({ pasa, titulo, resumen }: { pasa: boolean; titulo: string; resumen: string }) {
  const Icono = pasa ? ShieldCheck : ShieldAlert;
  return (
    <details open={!pasa} className="group">
      <summary className="flex cursor-pointer list-none items-start gap-1.5 [&::-webkit-details-marker]:hidden">
        <Icono size={15} className={cn("mt-[3px] shrink-0", pasa ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")} aria-hidden />
        <span>
          {titulo}{" "}
          <span className="whitespace-nowrap text-slate-500 dark:text-slate-400">
            Dictamen
            <ChevronDown size={13} className="ml-0.5 inline-block align-[-2px] transition-transform group-open:rotate-180" aria-hidden />
          </span>
        </span>
      </summary>
      <p className="mt-1.5 pl-[21px] text-slate-600 dark:text-slate-300">{resumen}</p>
    </details>
  );
}

export function EntradaHilo({
  item,
  proyectoId,
  elecciones,
  respuestasEnVuelo,
  onElegir,
  onOpcion,
  onDeshacer,
  rutaEstructurar,
}: {
  item: ItemHilo;
  proyectoId: string;
  elecciones: Record<string, string>;
  /** Lo que se está enviando a las preguntas abiertas, para mostrarlo ya respondido. */
  respuestasEnVuelo: RespuestaIdea[] | null;
  onElegir?: (preguntaId: string, opcionId: string) => void;
  /** Manda a Hugo una de las respuestas que sugirió, o lanza la ideación si la opción es de idear. */
  onOpcion?: (opcion: OpcionHilo) => void;
  onDeshacer?: (ideacionId: string, mensajeId: string) => void;
  /** Con el proyecto aún en Ideación, adónde se pasa a Estructuración tras aprobar la idea. */
  rutaEstructurar?: string;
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
          steps={item.enCurso ? [...pasosDeTraza(item.eventos), item.enCurso] : pasosDeTraza(item.eventos)}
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
            {item.enClaude ? "Revisé la idea que escribiste con Claude," : "Propuse"} <span className={DESTACADO}>{item.nombre}</span>. El perfil está en la carpeta Idea.
          </p>
          <Veredicto
            pasa={item.validacion.pasa}
            titulo={
              item.validacion.pasa
                ? "El validador la dio por buena."
                : `El validador dejó ${altas} ${altas === 1 ? "observación grave" : "observaciones graves"} tras ${item.rondas} ${item.rondas === 1 ? "versión" : "versiones"}.`
            }
            resumen={item.validacion.resumen}
          />
          {item.editados.length > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <PencilLine size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <span>Después del dictamen cambié en la ficha {enumerar(item.editados)}. El validador no revisó esos textos.</span>
            </p>
          )}
          {item.enRevision &&
            (item.validacion.pasa ? (
              <p>
                Si la ves bien, te propongo aprobarla y pasar a Estructuración con su clasificación precargada. También puedes
                preguntarme lo que quieras o decirme qué cambiar.
              </p>
            ) : (
              <p>Te propongo resolver primero las observaciones graves. Dime qué cambiar, pregúntame lo que quieras o apruébala si ya lo tienes resuelto.</p>
            ))}
          <AccesosEscritorio proyectoId={proyectoId} lugares={FICHA} />
        </MensajeHugo>
      );
    }

    case "error":
      return (
        <AvisoAgente tono={item.detenida ? "alerta" : "error"}>
          {item.texto} Al reintentar, Hugo reutiliza la investigación y los lotes que sigan vigentes.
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
          {mensaje.ajuste && <AjusteLanzado ajuste={mensaje.ajuste} />}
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
            <Veredicto
              pasa={mensaje.validacion.dictamen.pasa}
              titulo={mensaje.validacion.dictamen.pasa ? "El validador revisó la ficha y la dio por buena." : "El validador revisó la ficha y dejó observaciones graves."}
              resumen={mensaje.validacion.dictamen.resumen}
            />
          )}
          {mensaje.edicion && mensaje.edicion.length > 0 && (
            <CambiosEnFicha
              cambios={mensaje.edicion}
              deshecha={item.deshecha}
              onDeshacer={item.deshacible && item.ideacionId && onDeshacer ? () => onDeshacer(item.ideacionId!, mensaje.id) : undefined}
            />
          )}
          {(mensaje.validacion || (mensaje.edicion && mensaje.edicion.length > 0 && !item.deshecha)) && (
            <AccesosEscritorio proyectoId={proyectoId} lugares={FICHA} />
          )}
          {item.vigente && !item.deshecha && onOpcion && mensaje.opciones && mensaje.opciones.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {mensaje.opciones.map((o) => (
                <button key={o.etiqueta} type="button" title={o.mensaje} onClick={() => onOpcion(o)} className={CHIP}>
                  {o.accion === "idear" && <Sparkles size={11} aria-hidden />}
                  {o.etiqueta}
                </button>
              ))}
            </div>
          )}
        </MensajeHugo>
      );
    }

    case "posterior": {
      // Lo de otra etapa se lee aquí como registro: sus propuestas y cambios se manejan allá.
      const { mensaje } = item;
      if (mensaje.de === "equipo") return <BurbujaEquipo texto={mensaje.texto} etiqueta={item.propio ? "Tú" : "Equipo"} en={item.en} />;
      if (mensaje.error) return <AvisoAgente tono="alerta">{mensaje.texto}</AvisoAgente>;
      return (
        <MensajeHugo>
          <MarkdownIA>{mensaje.texto}</MarkdownIA>
          <FuentesExpediente texto={mensaje.texto} />
        </MensajeHugo>
      );
    }

    case "pensando":
      // Antes de idear, Hugo contesta en el canal del hilo: todavía no hay una idea.
      return <RespuestaEnVivo canalId={item.ideacionId ?? item.hiloId} mensajeId={item.mensajeId} />;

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
        <>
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
        {item.aprobada && item.vigente && rutaEstructurar && (
          <MensajeHugo>
            <p>Con la idea aprobada sigue Estructuración. Ahí revisas la clasificación normativa, que ya va precargada, y evalúo el expediente.</p>
            <Link href={rutaEstructurar} className={buttonVariants({ size: "sm" })}>
              Pasar a Estructuración
              <ArrowRight />
            </Link>
          </MensajeHugo>
        )}
        </>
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
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
      <details className="group min-w-0 text-xs text-slate-500 dark:text-slate-400">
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
        <p className="flex basis-full items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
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
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-300"
        >
          <Undo2 size={12} />
          Deshacer
        </button>
      )}
    </div>
  );
}

/** Desde este largo la instrucción del ajuste va plegada: es para el ideador y tapaba lo que Hugo hace después. */
const MAX_AJUSTE_VISIBLE = 240;

/** La nueva versión que Hugo lanzó, con la instrucción que le dio al ideador. */
function AjusteLanzado({ ajuste }: { ajuste: string }) {
  const largo = ajuste.length > MAX_AJUSTE_VISIBLE;
  return (
    <div className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      <Sparkles size={12} className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
      {largo ? (
        <details className="group min-w-0">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            Preparo otra versión con lo que pediste.{" "}
            <span className="whitespace-nowrap font-medium text-slate-600 hover:text-slate-800 dark:text-slate-300 dark:hover:text-slate-100">
              Ver las instrucciones
              <ChevronDown size={13} className="ml-0.5 inline-block align-[-2px] transition-transform group-open:rotate-180" aria-hidden />
            </span>
          </summary>
          <p className="mt-1.5 whitespace-pre-line">{ajuste}</p>
        </details>
      ) : (
        <span>Preparo otra versión con este ajuste: {ajuste}</span>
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
          ...(e.cobertura
            ? [`Lectura completa de ${e.cobertura.completos.length} documentos, parcial de ${e.cobertura.parciales.length}`]
            : e.documentos.length > 0 ? [`Leyó ${e.documentos.join(", ")}`] : []),
          ...(e.cobertura?.enProceso?.length
            ? [`Empezó con ${e.cobertura.enProceso.length} ${e.cobertura.enProceso.length === 1 ? "documento" : "documentos"} aún en proceso`]
            : []),
          ...(e.referencia.length > 0 ? [`Consultó en la biblioteca ${e.referencia.join(", ")}`] : []),
          ...(e.omitidos.length > 0 ? [`No alcanzó a leer ${e.omitidos.join(", ")}`] : []),
        ];
      case "preguntas":
        return [e.cantidad === 1 ? "Le planteó una pregunta al equipo" : `Le planteó ${e.cantidad} preguntas al equipo`];
      case "propuesta":
        if (e.enClaude) return ["Recibió el perfil escrito en Claude"];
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
