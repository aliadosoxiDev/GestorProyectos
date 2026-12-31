import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { EstadoProyecto } from "@/db/schema";
import { moverProyecto } from "../actions";
import { radicacionAlMover } from "../domain/estados";
import type { ProyectoResumen } from "../types";

/** El enlace del nombre en la tarjeta: es donde vive el foco. */
export const idEnlaceProyecto = (id: string) => `proyecto-${id}`;

/**
 * Mueve proyectos de etapa sin esperar al servidor. Vive por encima de los
 * filtros para que la lista, el orden y las cifras cambien a la vez, y para que
 * el aviso y el foco no se pierdan si la tarjeta deja de verse.
 * `focoDeReserva` recibe el foco cuando eso pasa.
 */
export function useMoverProyecto(proyectos: ProyectoResumen[], focoDeReserva: () => HTMLElement | null | undefined) {
  const [optimistas, aplicar] = useOptimistic(proyectos, (actuales, { id, destino }: { id: string; destino: EstadoProyecto }) =>
    actuales.map((p) => {
      if (p.id !== id) return p;
      // Igual que en el servidor: radicarlo fija la fecha y devolverlo a listo la borra.
      const radicadoEn = radicacionAlMover(p.estado, destino);
      return { ...p, estado: destino, radicadoEn: radicadoEn === undefined ? p.radicadoEn : radicadoEn };
    }),
  );
  const [moviendo, startTransition] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const porEnfocar = useRef<string | null>(null);

  // Al cambiar de etapa la tarjeta se monta de nuevo y el navegador suelta el foco. También si el servidor la devuelve.
  useEffect(() => {
    if (!porEnfocar.current) return;
    if (document.activeElement === document.body) {
      (document.getElementById(idEnlaceProyecto(porEnfocar.current)) ?? focoDeReserva())?.focus();
    }
    if (!moviendo) porEnfocar.current = null;
  }, [optimistas, moviendo, focoDeReserva]);

  const mover = (proyecto: ProyectoResumen, destino: EstadoProyecto, conTeclado: boolean) => {
    if (conTeclado) porEnfocar.current = proyecto.id;
    startTransition(async () => {
      aplicar({ id: proyecto.id, destino });
      try {
        const resultado = await moverProyecto({ id: proyecto.id, origen: proyecto.estado, destino });
        if (resultado) setAviso(resultado.error);
      } catch {
        setAviso("No se pudo mover el proyecto. Intenta de nuevo.");
      }
    });
  };

  return { proyectos: optimistas, mover, aviso, setAviso };
}
