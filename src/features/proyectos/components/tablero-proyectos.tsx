"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ArrowRight, ChevronsLeft, ChevronsRight, FileText, Folder, GripVertical, Hash, ListChecks, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useRef, useState, useTransition } from "react";
import type { EstadoProyecto } from "@/db/schema";
import { CarrilHorizontal } from "@/features/proyectos/components/carril-horizontal";
import { formatoDiaRelativo } from "@/lib/formato";
import { moverProyecto } from "../actions";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { COLORES_PROYECTO, colorDe } from "../domain/colores";
import { textoMunicipios } from "@/features/catalogos/divipola";
import { cubreVariosDepartamentos } from "@/features/catalogos/territorios";
import { EstadoBadge } from "@/components/estado/estado-badge";
import { rutaEscritorio } from "../domain/escritorio";
import { COLUMNAS, columnaDe, destinoEnColumna, destinosManuales, pasaPorAsistente, radicacionAlMover, tituloDe, type ColumnaTablero } from "../domain/estados";
import { codigoProyecto, nombreVisible } from "../domain/identidad";
import { PlazoRevisionCorto } from "./plazo-revision";
import { IndicadorHugo } from "./indicador-hugo";
import type { ProyectoResumen } from "../types";

const columnaPorId = (id: string | number | undefined) => COLUMNAS.find((c) => c.id === id);
const tituloColumna = (id: string | number) => columnaPorId(id)?.titulo ?? String(id);

const PUNTO_COLUMNA: Record<string, string> = {
  ideacion: "bg-violet-500",
  estructuracion: "bg-cielo-marca",
  formulacion: "bg-indigo-500",
  listo: "bg-teal-400",
  radicado: "bg-blue-600",
  aprobado: "bg-emerald-700",
  rechazado: "bg-rose-500",
};

const VACIO_COLUMNA: Record<string, string> = {
  ideacion: "Ideas nuevas sin estructurar",
  estructuracion: "Expedientes y evaluaciones",
  formulacion: "Documento técnico y MGA",
  listo: "Listos para enviar a MGA",
  radicado: "En revisión de la entidad",
  aprobado: "Proyectos aprobados",
  rechazado: "Proyectos rechazados",
};

/** Mensajes en español para lectores de pantalla durante el arrastre con teclado. */
function anuncios(nombreDe: (id: string | number) => string): Announcements {
  return {
    onDragStart: ({ active }) => `Tomaste ${nombreDe(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${nombreDe(active.id)} está sobre ${tituloColumna(over.id)}.` : `${nombreDe(active.id)} no está sobre ninguna columna.`,
    onDragEnd: ({ active, over }) =>
      over ? `${nombreDe(active.id)} quedó en ${tituloColumna(over.id)}.` : `${nombreDe(active.id)} volvió a su columna.`,
    onDragCancel: ({ active }) => `Se canceló el movimiento de ${nombreDe(active.id)}.`,
  };
}

export function TableroProyectos({ proyectos }: { proyectos: ProyectoResumen[] }) {
  const router = useRouter();
  const [optimistas, mover] = useOptimistic(proyectos, (actuales, { id, destino }: { id: string; destino: EstadoProyecto }) =>
    actuales.map((p) => {
      if (p.id !== id) return p;
      // Igual que en el servidor: radicarlo fija la fecha y devolverlo a listo la borra.
      const radicadoEn = radicacionAlMover(p.estado, destino);
      return { ...p, estado: destino, radicadoEn: radicadoEn === undefined ? p.radicadoEn : radicadoEn };
    }),
  );
  const [, startTransition] = useTransition();
  // dnd-kit numera sus ids de accesibilidad con un contador global que no coincide entre servidor y navegador.
  const idContexto = useId();
  const [activo, setActivo] = useState<ProyectoResumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Tras soltar, el navegador dispara un clic sobre la tarjeta: no debe abrir el proyecto.
  const recienArrastrado = useRef(false);

  const sensores = useSensors(
    // La distancia mínima deja que un clic normal siga abriendo el proyecto.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Enter queda para abrir el enlace. Espacio toma y suelta la tarjeta.
    useSensor(KeyboardSensor, { keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );

  const nombreDe = (id: string | number) => {
    const proyecto = optimistas.find((p) => p.id === id);
    return proyecto ? nombreVisible(proyecto) : "el proyecto";
  };

  function alEmpezar({ active }: DragStartEvent) {
    setError(null);
    recienArrastrado.current = true;
    setActivo(optimistas.find((p) => p.id === active.id) ?? null);
  }

  function alSoltar({ active, over }: DragEndEvent) {
    setActivo(null);
    setTimeout(() => (recienArrastrado.current = false), 0);
    const proyecto = optimistas.find((p) => p.id === active.id);
    const columna = columnaPorId(over?.id);
    if (!proyecto || !columna || columna.estados.includes(proyecto.estado)) return;
    const destino = destinoEnColumna(proyecto.estado, columna);
    if (!destino) {
      setError(`No se puede pasar de ${tituloDe(proyecto.estado)} a ${columna.titulo} a mano.`);
      return;
    }

    if (pasaPorAsistente(proyecto.estado, destino)) {
      router.push(`/proyectos/${proyecto.id}/estructurar`);
      return;
    }

    startTransition(async () => {
      mover({ id: proyecto.id, destino });
      try {
        const resultado = await moverProyecto({ id: proyecto.id, origen: proyecto.estado, destino });
        if (resultado) setError(resultado.error);
      } catch {
        setError("No se pudo mover el proyecto. Intenta de nuevo.");
      }
    });
  }


  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:border dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}
      <DndContext
        id={idContexto}
        sensors={sensores}
        onDragStart={alEmpezar}
        onDragEnd={alSoltar}
        onDragCancel={() => {
          setActivo(null);
          recienArrastrado.current = false;
        }}
        accessibility={{
          announcements: anuncios(nombreDe),
          screenReaderInstructions: {
            draggable:
              "Para mover un proyecto de etapa, pulsa espacio, usa las flechas para elegir la columna y pulsa espacio otra vez. Escape cancela.",
          },
        }}
      >
        {/* Las columnas se reparten el ancho. Si no caben, el carril muestra flechas en vez de barra. */}
        <CarrilHorizontal etiqueta="Tablero de proyectos" className="min-h-72 flex-1">
          <div className="flex min-w-full flex-1 gap-2">
            {COLUMNAS.map((columna) => (
              <Columna
                key={columna.id}
                columna={columna}
                proyectos={optimistas
                  .filter((p) => columna.estados.includes(p.estado))
                  // Dentro de la etapa, primero lo que va más adelante: la revisión humana arriba, y luego lo activo de Hugo.
                  .sort((a, b) => {
                    const diffEstado = columna.estados.indexOf(b.estado) - columna.estados.indexOf(a.estado);
                    if (diffEstado !== 0) return diffEstado;
                    return Number(Boolean(b.actividadHugo)) - Number(Boolean(a.actividadHugo));
                  })}
                arrastrando={activo !== null}
                aceptaActivo={activo !== null && destinoEnColumna(activo.estado, columna) !== undefined}
                esOrigen={activo !== null && columnaDe(activo.estado).id === columna.id}
                recienArrastrado={recienArrastrado}
              />
            ))}
          </div>
        </CarrilHorizontal>
        <DragOverlay dropAnimation={null}>{activo && <Tarjeta proyecto={activo} levantada subestado={columnaDe(activo.estado).estados.length > 1} />}</DragOverlay>
      </DndContext>
    </div>
  );
}

function Columna({
  columna,
  proyectos,
  arrastrando,
  aceptaActivo,
  esOrigen,
  recienArrastrado,
}: {
  columna: ColumnaTablero;
  proyectos: ProyectoResumen[];
  arrastrando: boolean;
  aceptaActivo: boolean;
  esOrigen: boolean;
  recienArrastrado: React.RefObject<boolean>;
}) {
  const { id, titulo, plegable = false } = columna;
  // Solo es zona de destino si algún proyecto de otra columna puede llegar a mano.
  const recibe = COLUMNAS.some((c) => c.id !== id && c.estados.some((o) => destinoEnColumna(o, columna) !== undefined));
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !recibe });
  const [plegada, setPlegada] = useState(plegable);
  const agrupa = columna.estados.length > 1;

  const resaltado = arrastrando
    ? aceptaActivo
      ? isOver
        ? "border-cielo-marca bg-white dark:bg-[#151d2c]"
        : "border-dashed border-slate-400 bg-white dark:border-slate-500 dark:bg-[#121824]"
      : esOrigen
        ? "border-slate-200/90 bg-slate-100/80 dark:border-white/10 dark:bg-white/[0.04]"
        : "border-slate-200/90 bg-slate-100/80 opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
    : "border-slate-200/90 bg-slate-100/80 dark:border-white/10 dark:bg-white/[0.04]";

  const anchoColumna = proyectos.length > 0 ? "min-w-60 flex-[1.35_1_0%]" : "min-w-36 flex-[0.75_1_0%]";
  const punto = PUNTO_COLUMNA[id] ?? "bg-slate-400";

  const contador = (
    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 tabular-nums dark:bg-white/10 dark:text-slate-300">
      {proyectos.length}
    </span>
  );

  // Plegada sigue siendo zona de destino: se puede soltar un proyecto sin desplegarla.
  if (plegada) {
    return (
      <section ref={setNodeRef} aria-label={titulo} className={`flex w-11 shrink-0 flex-col rounded-lg border transition-colors ${resaltado}`}>
        <button
          type="button"
          onClick={() => setPlegada(false)}
          aria-expanded={false}
          className="flex flex-1 flex-col items-center gap-2 rounded-lg py-3 text-slate-500 outline-none hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-400 dark:hover:text-slate-200"
        >
          <ChevronsLeft className="size-4" aria-hidden />
          <span className="sr-only">Mostrar la columna</span>
          {contador}
          <h2 className="text-sm font-medium [writing-mode:vertical-rl]">{titulo}</h2>
        </button>
      </section>
    );
  }

  return (
    <section
      ref={setNodeRef}
      aria-label={titulo}
      className={`flex min-h-0 ${anchoColumna} flex-col rounded-lg border transition-colors ${resaltado}`}
    >
      <header className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <h2 className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
          <span className={`size-2 shrink-0 rounded-full ${punto}`} aria-hidden />
          <span className="truncate">{titulo}</span>
        </h2>
        <span className="flex items-center gap-1">
          {contador}
          {plegable && (
            <button
              type="button"
              onClick={() => setPlegada(true)}
              aria-expanded
              className="rounded p-0.5 text-slate-400 outline-none hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-500 dark:hover:text-slate-300"
            >
              <ChevronsRight className="size-4" aria-hidden />
              <span className="sr-only">Plegar la columna</span>
            </button>
          )}
        </span>
      </header>
      {/*
       * Cada columna desplaza sus tarjetas por dentro. El espacio de la barra se reserva desde el inicio: si aparece
       * después, angosta las tarjetas, parte un título en dos líneas y Safari puede dejar la tarjeta con el alto viejo,
       * debajo de la siguiente. Por lo mismo las tarjetas no se encogen (`shrink-0`).
       */}
      <ul
        className={`scroll-sutil flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2 ${
          proyectos.length > 0 ? "[scrollbar-gutter:stable]" : ""
        }`}
      >
        {proyectos.length === 0 ? (
          <li className="flex flex-1 items-center justify-center px-2 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
            {VACIO_COLUMNA[id] ?? "Sin proyectos"}
          </li>
        ) : (
          proyectos.map((p) => (
            <li key={p.id} className="shrink-0">
              <TarjetaArrastrable proyecto={p} subestado={agrupa} recienArrastrado={recienArrastrado} />
            </li>
          ))
        )}
      </ul>
    </section>
  );
}

function TarjetaArrastrable({
  proyecto,
  subestado,
  recienArrastrado,
}: {
  proyecto: ProyectoResumen;
  subestado: boolean;
  recienArrastrado: React.RefObject<boolean>;
}) {
  const movible = destinosManuales(proyecto.estado).length > 0;
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: proyecto.id, disabled: !movible });

  return (
    <Link
      ref={setNodeRef}
      href={rutaEscritorio(proyecto.id)}
      {...(movible ? { ...attributes, ...listeners } : {})}
      // `attributes` pone role="button": la tarjeta sigue siendo un enlace.
      role="link"
      onClickCapture={(e) => {
        if (recienArrastrado.current) e.preventDefault();
      }}
      className={`block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${isDragging ? "opacity-30" : ""}`}
    >
      <Tarjeta proyecto={proyecto} movible={movible} subestado={subestado} />
    </Link>
  );
}

function Tarjeta({
  proyecto,
  movible,
  levantada,
  subestado,
}: {
  proyecto: ProyectoResumen;
  movible?: boolean;
  levantada?: boolean;
  /** Muestra en qué parte de la etapa va, en columnas que agrupan varios estados. */
  subestado?: boolean;
}) {
  const tonos = COLORES_PROYECTO[colorDe(proyecto)];
  const varios = cubreVariosDepartamentos(proyecto);
  // Con varios departamentos la tarjeta los cuenta: cuáles son y quién recibe en cada uno se ve en el detalle.
  const cobertura = varios ? `${proyecto.otrosTerritorios.length + 1} departamentos` : textoMunicipios(proyecto.departamento, proyecto.municipios);
  const catalogo = catalogoDe(proyecto);
  const esperaRevision = proyecto.estado === "en_revision";
  const codigo = codigoProyecto(proyecto);
  const hugo = proyecto.actividadHugo;
  const hugoTrabajando = hugo?.estado === "trabajando";
  const hugoEsperandoRespuesta = hugo?.estado === "esperando_respuesta";
  const hugoPorRevisar = hugo?.estado === "por_revisar";
  const hugoReemplazaBadge = Boolean(subestado && hugo && proyecto.estado === "en_evaluacion");
  return (
    <article
      className={`group rounded-md border bg-white p-3 text-left transition-all hover:shadow-sm dark:bg-[#141b29] ${
        hugoTrabajando
          ? "border-blue-200/90 ring-1 ring-blue-500/15 hover:border-blue-300 dark:border-blue-400/30 dark:ring-blue-400/15 dark:hover:border-blue-400/45"
          : hugoEsperandoRespuesta
            ? "border-amber-300/90 ring-1 ring-amber-500/15 hover:border-amber-400 dark:border-amber-500/35 dark:ring-amber-400/15 dark:hover:border-amber-400/50"
            : esperaRevision || hugoPorRevisar
              ? "border-amber-200 hover:border-amber-300 dark:border-amber-500/25 dark:hover:border-amber-500/40"
              : "border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/20"
      } ${levantada ? "rotate-1 cursor-grabbing shadow-lg" : movible ? "cursor-grab" : ""}`}
    >
      {/* El BPIN, o el ID MGA mientras llega, es como el equipo identifica un proyecto. Hasta el registro oficial no hay. */}
      {subestado && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-x-1.5">
            {hugoReemplazaBadge && hugo ? (
              <IndicadorHugo actividad={hugo} />
            ) : (
              <EstadoBadge estado={proyecto.estado} etiqueta={tituloDe(proyecto.estado)} />
            )}
            {!movible && !levantada && (
              <span title="Lo mueve el flujo de evaluación">
                <Lock className="size-3 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden />
                <span className="sr-only">Lo mueve el flujo de evaluación</span>
              </span>
            )}
          </div>
          {esperaRevision && (
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-700 group-hover:underline dark:text-amber-300">
              Revisar
              <ArrowRight className="size-3" aria-hidden />
            </span>
          )}
        </div>
      )}
      {hugo && !hugoReemplazaBadge && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <IndicadorHugo actividad={hugo} />
          {hugo.accion && (
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-700 group-hover:underline dark:text-amber-300">
              {hugo.accion}
              <ArrowRight className="size-3" aria-hidden />
            </span>
          )}
        </div>
      )}
      <p className="mb-1.5 flex items-center gap-1 text-xs tabular-nums">
        {codigo ? (
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
            <Hash className="size-3 text-slate-400 dark:text-slate-400" aria-hidden />
            <span className="sr-only">{codigo.etiqueta} </span>
            {codigo.valor}
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500"
            title="Nombre tentativo: la MGA asigna el definitivo al registrar el proyecto"
          >
            <Hash className="size-3" aria-hidden />
            Sin código MGA
          </span>
        )}
      </p>
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 items-start gap-x-2 text-sm leading-snug font-medium text-slate-900 dark:text-slate-100">
          {/* Carpetita del color del proyecto, la misma de la vista de carpetas. */}
          <Folder className="mt-0.5 size-4 shrink-0" style={{ color: tonos.fondo, fill: tonos.frente }} aria-hidden />
          <span title={proyecto.nombre} className="line-clamp-3">
            {nombreVisible(proyecto)}
          </span>
        </p>
        {(movible || levantada) && (
          <GripVertical
            className="mt-0.5 size-4 shrink-0 text-slate-300 group-hover:text-slate-400 dark:text-slate-600 dark:group-hover:text-slate-400"
            aria-hidden
          />
        )}
      </div>
      {((proyecto.entidad && !varios) || cobertura) && (
        <p className="mt-1.5 flex flex-wrap gap-x-2 text-xs text-slate-500 dark:text-slate-400">
          {proyecto.entidad && !varios && <span className="truncate">{proyecto.entidad}</span>}
          {cobertura && <span>{cobertura}</span>}
        </p>
      )}
      {proyecto.estado === "radicado" && proyecto.radicadoEn && catalogo && (
        <PlazoRevisionCorto {...catalogo} radicadoEn={new Date(proyecto.radicadoEn)} />
      )}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        {proyecto.requisitosEvaluables > 0 ? (
          <span className="flex items-center gap-1 tabular-nums" title="Requisitos que cumple según la última evaluación">
            <ListChecks className="size-3.5" aria-hidden />
            {proyecto.requisitosCumplen}/{proyecto.requisitosEvaluables} requisitos
          </span>
        ) : (
          <span className="flex items-center gap-1 tabular-nums">
            <FileText className="size-3.5" aria-hidden />
            {proyecto.documentos} {proyecto.documentos === 1 ? "documento" : "documentos"}
          </span>
        )}
        {/* A medianoche el servidor y el navegador pueden no coincidir en "hoy". */}
        <time dateTime={new Date(proyecto.updatedAt).toISOString()} suppressHydrationWarning>
          Actualizado {formatoDiaRelativo(proyecto.updatedAt)}
        </time>
      </div>
      {proyecto.requisitosEvaluables > 0 && (
        <Completitud cumplen={proyecto.requisitosCumplen} total={proyecto.requisitosEvaluables} alerta={esperaRevision} />
      )}
    </article>
  );
}

/** Barra de requisitos cumplidos. El texto de la tarjeta ya da la cifra. */
function Completitud({ cumplen, total, alerta }: { cumplen: number; total: number; alerta?: boolean }) {
  const completo = cumplen === total;
  const color = completo ? "bg-emerald-500" : alerta ? "bg-amber-500" : "bg-cielo-marca";
  return (
    <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden>
      <div className={`h-full rounded-full ${color}`} style={{ width: `${(cumplen / total) * 100}%` }} />
    </div>
  );
}
