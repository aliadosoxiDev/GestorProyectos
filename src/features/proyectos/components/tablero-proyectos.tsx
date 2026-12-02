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
import { FileText, GripVertical, Lock } from "lucide-react";
import Link from "next/link";
import { useId, useOptimistic, useRef, useState, useTransition } from "react";
import type { EstadoProyecto } from "@/db/schema";
import { CarrilHorizontal } from "@/components/carril-horizontal";
import { formatoFechaCorta } from "@/lib/formato";
import { moverProyecto } from "../actions";
import { COLUMNAS, destinosManuales, esColumnaAutomatica, puedeMover } from "../estados";
import type { ProyectoResumen } from "../types";

const tituloDe = (estado: EstadoProyecto) => COLUMNAS.find((c) => c.estado === estado)?.titulo ?? estado;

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
    actuales.map((p) => (p.id === id ? { ...p, estado: destino } : p)),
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
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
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
            {COLUMNAS.map(({ estado, titulo }) => (
              <Columna
                key={estado}
                estado={estado}
                titulo={titulo}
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
  proyectos,
  arrastrando,
  aceptaActivo,
  esOrigen,
  recienArrastrado,
}: {
  estado: EstadoProyecto;
  titulo: string;
  proyectos: ProyectoResumen[];
  arrastrando: boolean;
  aceptaActivo: boolean;
  esOrigen: boolean;
  recienArrastrado: React.RefObject<boolean>;
}) {
  const automatica = esColumnaAutomatica(estado);
  const { setNodeRef, isOver } = useDroppable({ id: estado, disabled: automatica });

  const resaltado = arrastrando
    ? aceptaActivo
      ? isOver
        ? "border-slate-900 bg-white"
        : "border-dashed border-slate-400 bg-white"
      : esOrigen
        ? "border-slate-200 bg-slate-100/70"
        : "border-slate-200 bg-slate-100/70 opacity-50"
    : "border-slate-200 bg-slate-100/70";

  return (
    <section
      ref={setNodeRef}
      aria-label={titulo}
      className={`flex min-h-0 min-w-44 flex-1 basis-0 flex-col rounded-lg border transition-colors ${resaltado}`}
    >
      <header className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          {titulo}
          {automatica && (
            <span title="Lo mueve el flujo de evaluación">
              <Lock className="size-3.5 text-slate-400" aria-hidden />
              <span className="sr-only">Lo mueve el flujo de evaluación</span>
            </span>
          )}
        </h2>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 tabular-nums">
          {proyectos.length}
        </span>
      </header>
      {/* Cada columna desplaza sus tarjetas por dentro. */}
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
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
      className={`block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${isDragging ? "opacity-30" : ""}`}
    >
      <Tarjeta proyecto={proyecto} movible={movible} />
    </Link>
  );
}

function Tarjeta({ proyecto, movible, levantada }: { proyecto: ProyectoResumen; movible?: boolean; levantada?: boolean }) {
  return (
    <article
      className={`group rounded-md border border-slate-200 bg-white p-3 text-left transition-shadow hover:border-slate-300 ${
        levantada ? "rotate-1 cursor-grabbing shadow-lg" : movible ? "cursor-grab" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-slate-900">{proyecto.nombre}</p>
        {(movible || levantada) && <GripVertical className="mt-0.5 size-4 shrink-0 text-slate-300 group-hover:text-slate-400" aria-hidden />}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-slate-500">
        <span>{proyecto.entidad}</span>
        {proyecto.municipio && <span>{proyecto.municipio}</span>}
      </p>
      <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1 tabular-nums">
          <FileText className="size-3.5" aria-hidden />
          {proyecto.documentos} {proyecto.documentos === 1 ? "documento" : "documentos"}
        </span>
        <time dateTime={new Date(proyecto.updatedAt).toISOString()}>{formatoFechaCorta(proyecto.updatedAt)}</time>
      </div>
    </article>
  );
}
