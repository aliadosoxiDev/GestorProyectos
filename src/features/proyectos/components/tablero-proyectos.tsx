"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { EstadoProyecto } from "@/db/schema";
import { COLUMNAS, destinoEnColumna, motivoNoMover, pasaPorAsistente, type ColumnaTablero } from "../domain/estados";
import { nombreVisible } from "../domain/identidad";
import { repartirAncho } from "../domain/reparto-tablero";
import type { ProyectoResumen } from "../types";
import { anuncios, columnaPorId, crearDeteccion, INSTRUCCIONES_ARRASTRE } from "./arrastre-tablero";
import { TarjetaLevantada, TarjetaProyecto } from "./tarjeta-proyecto";

const PUNTO_COLUMNA: Record<string, string> = {
  ideacion: "bg-violet-500",
  estructuracion: "bg-cielo-marca",
  formulacion: "bg-indigo-500",
  listo: "bg-teal-400",
  radicado: "bg-blue-600",
  aprobado: "bg-emerald-700",
  rechazado: "bg-rose-500",
};

/**
 * Tablero por etapas. Las tres de trabajo tienen columna propia y las cuatro de
 * cierre comparten la última: con cuatro columnas anchas se leen los nombres y
 * las siete cuentas siguen a la vista. `proyectos` son todos y deciden los anchos,
 * así buscar no los cambia. Con `filtrando` se muestra todo lo que está en
 * `visibles`, también lo que las etapas de cierre no enseñan de entrada.
 */
export function TableroProyectos({
  proyectos,
  visibles,
  filtrando,
  alMover,
  alAvisar,
}: {
  proyectos: ProyectoResumen[];
  visibles: ProyectoResumen[];
  filtrando: boolean;
  alMover: (proyecto: ProyectoResumen, destino: EstadoProyecto, conTeclado: boolean) => void;
  alAvisar: (aviso: string | null) => void;
}) {
  const router = useRouter();
  // dnd-kit numera sus ids de accesibilidad con un contador global que no coincide entre servidor y navegador.
  const idContexto = useId();
  const [activo, setActivo] = useState<ProyectoResumen | null>(null);
  const [deteccion] = useState(crearDeteccion);
  /** Etapas de cierre que muestran todas sus tarjetas. */
  const [abiertas, setAbiertas] = useState<readonly string[]>([]);
  // Tras soltar, el navegador dispara un clic sobre la tarjeta: no debe abrir el proyecto.
  const recienArrastrado = useRef(false);

  const sensores = useSensors(
    // La distancia mínima deja que un clic normal siga abriendo el proyecto.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Con el dedo hay que mantener oprimido: si no, desplazar la página movería tarjetas.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Enter queda para abrir el enlace. Espacio toma y suelta la tarjeta.
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
      coordinateGetter: deteccion.saltarDeColumna,
      // Sin animar: la siguiente flecha ya encuentra la página en su sitio.
      scrollBehavior: "auto",
    }),
  );

  function alEmpezar({ active }: DragStartEvent) {
    alAvisar(null);
    deteccion.empezar();
    recienArrastrado.current = true;
    setActivo(proyectos.find((p) => p.id === active.id) ?? null);
  }

  function alTerminar() {
    setActivo(null);
    setTimeout(() => (recienArrastrado.current = false), 0);
  }

  function alSoltar({ active, over, activatorEvent }: DragEndEvent) {
    alTerminar();
    const proyecto = proyectos.find((p) => p.id === active.id);
    const columna = columnaPorId(over?.id);
    if (!proyecto || !columna || columna.estados.includes(proyecto.estado)) return;
    const destino = destinoEnColumna(proyecto.estado, columna);
    if (!destino) {
      alAvisar(`${nombreVisible(proyecto)} sigue donde estaba. ${motivoNoMover(proyecto.estado, columna)}`);
      return;
    }

    if (pasaPorAsistente(proyecto.estado, destino)) {
      router.push(`/proyectos/${proyecto.id}/estructurar`);
      return;
    }

    const conTeclado = activatorEvent instanceof KeyboardEvent;
    // Si cae en una etapa plegada, se abre: el foco sigue en la tarjeta.
    if (conTeclado) setAbiertas((previas) => [...previas, columna.id]);
    alMover(proyecto, destino, conTeclado);
  }

  const alternar = (id: string) => setAbiertas((previas) => (previas.includes(id) ? previas.filter((a) => a !== id) : [...previas, id]));
  const enColumna = (columna: ColumnaTablero) => proyectos.filter((p) => columna.estados.includes(p.estado));
  const idsVisibles = new Set(visibles.map((p) => p.id));
  const porColumna = (columna: ColumnaTablero) => enColumna(columna).filter((p) => idsVisibles.has(p.id));
  // Al buscar o filtrar, las etapas sin resultados bajan a un renglón al final. Siguen recibiendo tarjetas.
  const sinResultados = filtrando ? COLUMNAS.filter((c) => porColumna(c).length === 0) : [];
  const conLugar = COLUMNAS.filter((c) => !sinResultados.includes(c));
  const trabajo = conLugar.filter((c) => !c.cierre);
  const cierre = conLugar.filter((c) => c.cierre);
  const pistas = (partes: number) => {
    const anchos = repartirAncho(
      TRABAJO.map((c) => enColumna(c).length),
      CIERRE.reduce((total, c) => total + enColumna(c).length, 0),
      partes,
    ).map((ancho, i) => (ancho !== "encabezado" ? `minmax(0, ${ancho}fr)` : i < TRABAJO.length ? "8rem" : "9.25rem"));
    // El ancho de las que no tienen resultados queda reservado al final: las demás no se estiran.
    const conResultados = [...TRABAJO.map((c) => trabajo.includes(c)), cierre.length > 0];
    return [...anchos.filter((_, i) => conResultados[i]), ...anchos.filter((_, i) => !conResultados[i])].join(" ");
  };
  const pintar = (columna: ColumnaTablero) => (
    <Columna
      key={columna.id}
      columna={columna}
      proyectos={porColumna(columna)}
      filtrando={filtrando}
      abierta={abiertas.includes(columna.id)}
      alAlternar={() => alternar(columna.id)}
      activo={activo}
      recienArrastrado={recienArrastrado}
    />
  );

  return (
    <DndContext
      id={idContexto}
      sensors={sensores}
      collisionDetection={deteccion.columnaActual}
      onDragStart={alEmpezar}
      onDragEnd={alSoltar}
      onDragCancel={alTerminar}
      accessibility={{ announcements: anuncios(proyectos), screenReaderInstructions: { draggable: INSTRUCCIONES_ARRASTRE } }}
    >
      <div className="@container flex flex-1 flex-col gap-6">
        <div
          style={{ "--pistas": pistas(3), "--pistas-anchas": pistas(4) } as CSSProperties}
          className="grid flex-1 gap-x-3 gap-y-3 @lg:grid-cols-2 @lg:gap-y-6 @min-[50rem]:grid-cols-(--pistas) @5xl:grid-cols-(--pistas-anchas) @5xl:gap-x-5"
        >
          {trabajo.map(pintar)}
          {/* Las etapas de cierre comparten la última columna. No es pegajosa: desplegada mide más que la pantalla, y dnd-kit perdería la cuenta de dónde está cada etapa. */}
          {cierre.length > 0 && <div className="flex flex-col gap-3 @5xl:gap-4">{cierre.map(pintar)}</div>}
        </div>
        {sinResultados.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            Sin resultados en
            {sinResultados.map((columna) => (
              <EtapaSinResultados key={columna.id} columna={columna} activo={activo} />
            ))}
          </div>
        )}
      </div>
      <DragOverlay dropAnimation={null}>{activo && <TarjetaLevantada proyecto={activo} />}</DragOverlay>
    </DndContext>
  );
}

const TRABAJO = COLUMNAS.filter((c) => !c.cierre);
const CIERRE = COLUMNAS.filter((c) => c.cierre);

/** Zona de destino de una etapa. Mientras se arrastra, dice con el contorno si recibe el proyecto. */
function useZona(columna: ColumnaTablero, activo: ProyectoResumen | null) {
  const { setNodeRef, isOver } = useDroppable({ id: columna.id });
  if (!activo) return { setNodeRef, marco: "" };
  if (destinoEnColumna(activo.estado, columna)) {
    return {
      setNodeRef,
      marco: `outline-2 outline-offset-4 ${isOver ? "outline-cielo-marca" : "outline-dashed outline-slate-400 dark:outline-slate-500"}`,
    };
  }
  return { setNodeRef, marco: columna.estados.includes(activo.estado) ? "" : "opacity-50" };
}

function EtapaSinResultados({ columna, activo }: { columna: ColumnaTablero; activo: ProyectoResumen | null }) {
  const { setNodeRef, marco } = useZona(columna, activo);
  return (
    <span ref={setNodeRef} className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium ${marco}`}>
      <span className="size-1.5 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden />
      {columna.titulo}
    </span>
  );
}

function Columna({
  columna,
  proyectos,
  filtrando,
  abierta,
  alAlternar,
  activo,
  recienArrastrado,
}: {
  columna: ColumnaTablero;
  proyectos: ProyectoResumen[];
  filtrando: boolean;
  abierta: boolean;
  alAlternar: () => void;
  /** El proyecto que se está arrastrando. */
  activo: ProyectoResumen | null;
  recienArrastrado: RefObject<boolean>;
}) {
  const { id, titulo, cierre } = columna;
  const { setNodeRef, marco } = useZona(columna, activo);
  const vacia = proyectos.length === 0;
  // Lo que se busca o se filtra nunca queda escondido.
  const recortable = !filtrando && cierre !== undefined && proyectos.length > cierre.deEntrada;
  const visibles = recortable && !abierta ? proyectos.slice(0, cierre.deEntrada) : proyectos;

  return (
    <section ref={setNodeRef} aria-label={titulo} className={`min-w-0 rounded-lg ${marco}`}>
      {/* Pegajoso: al bajar en una etapa larga se sigue viendo en cuál se está. El área que se desplaza tiene `py-8` en el layout. */}
      <header
        className={`sticky -top-8 z-10 flex items-center gap-2 border-b bg-slate-50 dark:bg-[#0b0f17] ${
          vacia ? "h-7 border-slate-200/70 text-slate-600 @lg:h-9 dark:border-white/5 dark:text-slate-400" : "h-9 border-slate-300 text-slate-800 dark:border-white/15 dark:text-slate-100"
        }`}
      >
        <span className={`size-2 shrink-0 rounded-full ${vacia ? "bg-slate-300 dark:bg-slate-600" : PUNTO_COLUMNA[id]}`} aria-hidden />
        <h2 className={`truncate text-[13px] ${vacia ? "font-medium" : "font-semibold"}`}>{titulo}</h2>
        <span className="text-[13px] tabular-nums text-slate-600 dark:text-slate-400">
          {proyectos.length}
          <span className="sr-only">{proyectos.length === 1 ? " proyecto" : " proyectos"}</span>
        </span>
        {recortable && (
          <button
            type="button"
            onClick={alAlternar}
            aria-expanded={abierta}
            className="ml-auto flex items-center gap-1 rounded px-1 text-xs font-medium text-slate-600 outline-none hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-ring dark:text-slate-400 dark:hover:text-white"
          >
            {abierta ? "Ver menos" : cierre.deEntrada === 0 ? "Ver" : "Ver todos"}
            <span className="sr-only"> en {titulo}</span>
            <ChevronDown className={`size-3.5 ${abierta ? "rotate-180" : ""}`} aria-hidden />
          </button>
        )}
      </header>
      {visibles.length > 0 && (
        // Dos tarjetas por fila donde la columna alcanza, sin que ninguna quede angosta.
        <ul className="grid gap-2 pt-2 @min-[50rem]:grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] @5xl:grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))]">
          {visibles.map((p) => (
            <li key={p.id} className="min-w-0">
              <TarjetaProyecto proyecto={p} recienArrastrado={recienArrastrado} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
