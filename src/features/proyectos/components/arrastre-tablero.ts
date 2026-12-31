import { pointerWithin, type Announcements, type CollisionDetection, type KeyboardCoordinateGetter, type UniqueIdentifier } from "@dnd-kit/core";
import type { EstadoProyecto } from "@/db/schema";
import { COLUMNAS, columnaDe, destinoEnColumna, pasaPorAsistente } from "../domain/estados";
import { nombreVisible } from "../domain/identidad";
import type { ProyectoResumen } from "../types";

export const columnaPorId = (id: UniqueIdentifier | undefined) => COLUMNAS.find((c) => c.id === id);

const PASO: Record<string, 1 | -1> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Sobre qué etapa va la tarjeta. Con ratón o dedo es la que está bajo el
 * cursor, con las áreas que guarda dnd-kit: solo sirven mientras ninguna etapa
 * sea pegajosa, porque les descuenta todo el desplazamiento. Con teclado manda
 * la etapa elegida con las flechas, y la posición solo dibuja la tarjeta.
 */
export function crearDeteccion() {
  let elegida: UniqueIdentifier | null = null;

  /** Cada flecha salta a la etapa vecina, la acepte o no: soltarla donde no va explica por qué. */
  const saltarDeColumna: KeyboardCoordinateGetter = (evento, { context: { active, collisionRect, droppableContainers } }) => {
    const paso = PASO[evento.code];
    const estado: EstadoProyecto | undefined = active?.data.current?.estado;
    if (!paso || !estado || !collisionRect) return;
    evento.preventDefault();
    const actual = COLUMNAS.findIndex((c) => c.id === (elegida ?? columnaDe(estado).id));
    const destino = COLUMNAS[actual + paso];
    const zona = destino && droppableContainers.get(destino.id)?.node.current;
    if (!zona) return;
    elegida = destino.id;
    zona.scrollIntoView({ block: "nearest", behavior: "instant" });
    const { left, width, bottom } = zona.getBoundingClientRect();
    // Colgada del encabezado, que es pegajoso, para que se lea a qué etapa llegó.
    const encabezado = zona.querySelector("header")?.getBoundingClientRect().bottom ?? bottom;
    return { x: left + (width - collisionRect.width) / 2, y: Math.min(encabezado + 4, bottom - 2) };
  };

  const columnaActual: CollisionDetection = (args) => {
    if (args.pointerCoordinates) return pointerWithin(args);
    const estado: EstadoProyecto | undefined = args.active.data.current?.estado;
    const id = elegida ?? (estado && columnaDe(estado).id);
    return args.droppableContainers.filter((zona) => zona.id === id).map((zona) => ({ id: zona.id }));
  };

  return { saltarDeColumna, columnaActual, empezar: () => void (elegida = null) };
}

export const INSTRUCCIONES_ARRASTRE =
  "Para mover un proyecto de etapa, pulsa espacio, usa las flechas para elegir la etapa y pulsa espacio otra vez. Escape cancela.";

/** Mensajes en español para lectores de pantalla durante el arrastre. */
export function anuncios(proyectos: readonly ProyectoResumen[]): Announcements {
  const nombreDe = (id: UniqueIdentifier) => {
    const proyecto = proyectos.find((p) => p.id === id);
    return proyecto ? nombreVisible(proyecto) : "el proyecto";
  };
  return {
    onDragStart: ({ active }) => `Tomaste ${nombreDe(active.id)}.`,
    onDragOver: ({ active, over }) => {
      const estado: EstadoProyecto | undefined = active.data.current?.estado;
      const columna = columnaPorId(over?.id);
      if (!estado || !columna) return `${nombreDe(active.id)} no está sobre ninguna etapa.`;
      if (columna.estados.includes(estado)) return `${nombreDe(active.id)} está en su etapa, ${columna.titulo}.`;
      return `${nombreDe(active.id)} está sobre ${columna.titulo}.${destinoEnColumna(estado, columna) ? "" : " Aquí no se puede soltar."}`;
    },
    onDragEnd: ({ active, over }) => {
      const estado: EstadoProyecto | undefined = active.data.current?.estado;
      const columna = columnaPorId(over?.id);
      const destino = estado && columna && destinoEnColumna(estado, columna);
      // Si la etapa no lo acepta, habla solo el aviso de la página, que trae el motivo.
      if (estado && columna && !destino && !columna.estados.includes(estado)) return;
      if (!destino) return `${nombreDe(active.id)} sigue en su etapa.`;
      return pasaPorAsistente(estado, destino)
        ? `Se abre el asistente para pasar ${nombreDe(active.id)} a ${columna.titulo}.`
        : `Soltaste ${nombreDe(active.id)} en ${columna.titulo}.`;
    },
    onDragCancel: ({ active }) => `Se canceló el movimiento. ${nombreDe(active.id)} sigue en su etapa.`,
  };
}
