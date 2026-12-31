import type { Active, ClientRect, DroppableContainer, Over } from "@dnd-kit/core";
import { describe, expect, it, vi } from "vitest";
import type { ProyectoResumen } from "../types";
import { anuncios, crearDeteccion } from "./arrastre-tablero";

const area = (top: number, height: number): ClientRect => ({ top, height, bottom: top + height, left: 1141, width: 264, right: 1405 });

const AREAS = { listo: area(0, 129), radicado: area(145, 267), aprobado: area(428, 36), rechazado: area(480, 36) };

const zonas = Object.entries(AREAS).map(
  ([id, rect]) =>
    ({
      id,
      node: { current: { getBoundingClientRect: () => rect, scrollIntoView: vi.fn(), querySelector: () => null } },
    }) as unknown as DroppableContainer,
);
const activo = { id: "p1", data: { current: { estado: "radicado" } } } as unknown as Active;
const collisionRect = area(300, 109);

function etapaEn(deteccion: ReturnType<typeof crearDeteccion>, y: number | null) {
  return deteccion.columnaActual({
    active: activo,
    collisionRect,
    droppableRects: new Map(Object.entries(AREAS)),
    droppableContainers: zonas,
    pointerCoordinates: y === null ? null : { x: 1210, y },
  })[0]?.id;
}

describe("crearDeteccion", () => {
  it("con ratón manda el cursor y no la tarjeta: entre dos etapas no hay destino", () => {
    const deteccion = crearDeteccion();
    expect(etapaEn(deteccion, 400)).toBe("radicado");
    expect(etapaEn(deteccion, 440)).toBe("aprobado");
    expect(etapaEn(deteccion, 500)).toBe("rechazado");
    expect(etapaEn(deteccion, 420)).toBeUndefined();
  });

  it("con teclado, el destino es la etapa elegida con las flechas aunque las áreas digan otra cosa", () => {
    const deteccion = crearDeteccion();
    const contexto = { active: activo, collisionRect, droppableContainers: new Map(zonas.map((z) => [z.id, z])) };
    const flecha = (code: string) =>
      deteccion.saltarDeColumna({ code, preventDefault: () => {} } as KeyboardEvent, {
        active: "p1",
        currentCoordinates: { x: 0, y: 0 },
        context: contexto,
      } as unknown as Parameters<typeof deteccion.saltarDeColumna>[1]);

    expect(etapaEn(deteccion, null)).toBe("radicado");
    flecha("ArrowRight");
    expect(etapaEn(deteccion, null)).toBe("aprobado");
    flecha("ArrowRight");
    expect(etapaEn(deteccion, null)).toBe("rechazado");
    // No hay más etapas: se queda en la última.
    flecha("ArrowRight");
    expect(etapaEn(deteccion, null)).toBe("rechazado");
    flecha("ArrowLeft");
    expect(etapaEn(deteccion, null)).toBe("aprobado");

    deteccion.empezar();
    expect(etapaEn(deteccion, null)).toBe("radicado");
  });
});

describe("anuncios", () => {
  const soltarEn = (id: string | null) =>
    anuncios([{ id: "p1", nombre: "Aulas modulares" } as ProyectoResumen]).onDragEnd({
      active: { id: "p1", data: { current: { estado: "en_revision" } } } as unknown as Active,
      over: id === null ? null : ({ id } as Over),
    });

  it("calla al soltar donde no se puede, porque el aviso de la página ya da el motivo", () => {
    expect(soltarEn("formulacion")).toBeUndefined();
  });

  it("habla cuando no hay aviso: en su propia etapa o fuera de todas", () => {
    expect(soltarEn("estructuracion")).toBe("Aulas modulares sigue en su etapa.");
    expect(soltarEn(null)).toBe("Aulas modulares sigue en su etapa.");
  });
});
