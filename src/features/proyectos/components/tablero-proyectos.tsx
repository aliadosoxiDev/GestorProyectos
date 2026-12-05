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
import { ChevronsLeft, ChevronsRight, FileText, Folder, GripVertical, Hash, ListChecks, Lock } from "lucide-react";
import Link from "next/link";
import { useId, useOptimistic, useRef, useState, useTransition } from "react";
import type { EstadoProyecto } from "@/db/schema";
import { CarrilHorizontal } from "@/components/carril-horizontal";
import { formatoFechaCorta } from "@/lib/formato";
import { moverProyecto } from "../actions";
import { COLORES_PROYECTO, colorDe } from "../colores";
import { textoMunicipios } from "../divipola";
import { COLUMNAS, destinosManuales, esColumnaAutomatica, puedeMover, radicacionAlMover, tituloDe } from "../estados";
import { PlazoRevisionCorto } from "./plazo-revision";
import type { ProyectoResumen } from "../types";

/** Mensajes en español para lectores de pantalla durante el arrastre con teclado. */
function anuncios(nombreDe: (id: string | number) => string): Announcements {
  return {
    onDragStart: ({ active }) => `Tomaste ${nombreDe(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${nombreDe(active.id)} está sobre ${tituloDe(over.id as EstadoProyecto)}.` : `${nombreDe(active.id)} no está sobre ninguna columna.`,
    onDragEnd: ({ active, over }) =>
      over ? `${nombreDe(active.id)} quedó en ${tituloDe(over.id as EstadoProyecto)}.` : `${nombreDe(active.id)} volvió a su columna.`,
    onDragCancel: ({ active }) => `Se canceló el movimiento de ${nombreDe(active.id)}.`,
  };
}

export function TableroProyectos({ proyectos }: { proyectos: ProyectoResumen[] }) {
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

  const nombreDe = (id: string | number) => optimistas.find((p) => p.id === id)?.nombre ?? "el proyecto";

  function alEmpezar({ active }: DragStartEvent) {
    setError(null);
    recienArrastrado.current = true;
    setActivo(optimistas.find((p) => p.id === active.id) ?? null);
  }

  function alSoltar({ active, over }: DragEndEvent) {
    setActivo(null);
    setTimeout(() => (recienArrastrado.current = false), 0);
    const proyecto = optimistas.find((p) => p.id === active.id);
    const destino = over?.id as EstadoProyecto | undefined;
    if (!proyecto || !destino || destino === proyecto.estado) return;
    if (!puedeMover(proyecto.estado, destino)) {
      setError(`No se puede pasar de ${tituloDe(proyecto.estado)} a ${tituloDe(destino)} a mano.`);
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

  const destinosActivos = activo ? destinosManuales(activo.estado) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Lock className="size-3.5 text-slate-400 dark:text-slate-500" aria-hidden />
        Columnas que mueve el flujo de evaluación. Sus proyectos no se arrastran a mano.
      </p>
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
            {COLUMNAS.map(({ estado, titulo, plegable }) => (
              <Columna
                key={estado}
                estado={estado}
                titulo={titulo}
                plegable={plegable}
                proyectos={optimistas.filter((p) => p.estado === estado)}
                arrastrando={activo !== null}
                aceptaActivo={destinosActivos.includes(estado)}
                esOrigen={activo?.estado === estado}
                recienArrastrado={recienArrastrado}
              />
            ))}
          </div>
        </CarrilHorizontal>
        <DragOverlay dropAnimation={null}>{activo && <Tarjeta proyecto={activo} levantada />}</DragOverlay>
      </DndContext>
    </div>
  );
}

function Columna({
  estado,
  titulo,
  plegable = false,
  proyectos,
  arrastrando,
  aceptaActivo,
  esOrigen,
  recienArrastrado,
}: {
  estado: EstadoProyecto;
  titulo: string;
  plegable?: boolean;
  proyectos: ProyectoResumen[];
  arrastrando: boolean;
  aceptaActivo: boolean;
  esOrigen: boolean;
  recienArrastrado: React.RefObject<boolean>;
}) {
  const automatica = esColumnaAutomatica(estado);
  const { setNodeRef, isOver } = useDroppable({ id: estado, disabled: automatica });
  const [plegada, setPlegada] = useState(plegable);

  const resaltado = arrastrando
    ? aceptaActivo
      ? isOver
        ? "border-cielo-marca bg-white dark:bg-[#151d2c]"
        : "border-dashed border-slate-400 bg-white dark:border-slate-500 dark:bg-[#121824]"
      : esOrigen
        ? "border-slate-200 bg-slate-100/70 dark:border-white/10 dark:bg-white/[0.04]"
        : "border-slate-200 bg-slate-100/70 opacity-50 dark:border-white/10 dark:bg-white/[0.04]"
    : "border-slate-200 bg-slate-100/70 dark:border-white/10 dark:bg-white/[0.04]";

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
      className={`flex min-h-0 min-w-44 flex-1 basis-0 flex-col rounded-lg border transition-colors ${resaltado}`}
    >
      <header className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">
          {titulo}
          {automatica && (
            <span title="Lo mueve el flujo de evaluación">
              <Lock className="size-3.5 text-slate-400 dark:text-slate-500" aria-hidden />
              <span className="sr-only">Lo mueve el flujo de evaluación</span>
            </span>
          )}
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
      {/* Cada columna desplaza sus tarjetas por dentro. */}
      <ul className="scroll-sutil flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {proyectos.map((p) => (
          <li key={p.id}>
            <TarjetaArrastrable proyecto={p} recienArrastrado={recienArrastrado} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TarjetaArrastrable({
  proyecto,
  recienArrastrado,
}: {
  proyecto: ProyectoResumen;
  recienArrastrado: React.RefObject<boolean>;
}) {
  const movible = destinosManuales(proyecto.estado).length > 0;
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: proyecto.id, disabled: !movible });

  return (
    <Link
      ref={setNodeRef}
      href={`/proyectos/${proyecto.id}`}
      {...(movible ? { ...attributes, ...listeners } : {})}
      // `attributes` pone role="button": la tarjeta sigue siendo un enlace.
      role="link"
      onClickCapture={(e) => {
        if (recienArrastrado.current) e.preventDefault();
      }}
      className={`block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${isDragging ? "opacity-30" : ""}`}
    >
      <Tarjeta proyecto={proyecto} movible={movible} />
    </Link>
  );
}

function Tarjeta({ proyecto, movible, levantada }: { proyecto: ProyectoResumen; movible?: boolean; levantada?: boolean }) {
  const tonos = COLORES_PROYECTO[colorDe(proyecto)];
  const cobertura = textoMunicipios(proyecto.departamento, proyecto.municipios);
  return (
    <article
      className={`group rounded-md border border-slate-200 bg-white p-3 text-left transition-shadow hover:border-slate-300 dark:border-white/10 dark:bg-[#141b29] dark:hover:border-white/20 ${
        levantada ? "rotate-1 cursor-grabbing shadow-lg" : movible ? "cursor-grab" : ""
      }`}
    >
      {/* El BPIN es como el equipo identifica un proyecto. Hasta el registro oficial no hay. */}
      <p className="mb-1.5 flex items-center gap-1 text-xs tabular-nums">
        <Hash className="size-3 text-slate-400 dark:text-slate-500" aria-hidden />
        {proyecto.bpin ? (
          <span className="font-medium text-slate-700 dark:text-slate-200">
            <span className="sr-only">BPIN </span>
            {proyecto.bpin}
          </span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500" title="Nombre tentativo: la MGA asigna el definitivo al registrar el proyecto">
            Sin BPIN, nombre tentativo
          </span>
        )}
      </p>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-start gap-x-2 text-sm font-medium text-slate-900 dark:text-slate-100">
          {/* Carpetita del color del proyecto, la misma de la vista de carpetas. */}
          <Folder className="mt-px size-4 shrink-0" style={{ color: tonos.fondo, fill: tonos.frente }} aria-hidden />
          {proyecto.nombre}
        </p>
        {(movible || levantada) && (
          <GripVertical
            className="mt-0.5 size-4 shrink-0 text-slate-300 group-hover:text-slate-400 dark:text-slate-600 dark:group-hover:text-slate-400"
            aria-hidden
          />
        )}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-slate-500 dark:text-slate-400">
        <span>{proyecto.entidad}</span>
        {cobertura && <span>{cobertura}</span>}
      </p>
      {proyecto.estado === "radicado" && proyecto.radicadoEn && (
        <PlazoRevisionCorto modalidad={proyecto.modalidad} fase={proyecto.fase} opcion={proyecto.opcion} radicadoEn={new Date(proyecto.radicadoEn)} />
      )}
      <div className="mt-3 flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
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
        <time dateTime={new Date(proyecto.updatedAt).toISOString()}>{formatoFechaCorta(proyecto.updatedAt)}</time>
      </div>
      {proyecto.requisitosEvaluables > 0 && <Completitud cumplen={proyecto.requisitosCumplen} total={proyecto.requisitosEvaluables} />}
    </article>
  );
}

/** Barra de requisitos cumplidos. El texto de la tarjeta ya da la cifra. */
function Completitud({ cumplen, total }: { cumplen: number; total: number }) {
  const completo = cumplen === total;
  return (
    <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" aria-hidden>
      <div className={`h-full rounded-full ${completo ? "bg-emerald-500" : "bg-cielo-marca"}`} style={{ width: `${(cumplen / total) * 100}%` }} />
    </div>
  );
}
