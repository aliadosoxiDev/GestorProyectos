"use client";

import { useState, useTransition } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { BOTON_AGENTE, ErrorAgente } from "@/components/hugo/agente-hugo";
import { solicitarEvaluacion } from "@/features/evaluaciones/actions";
import { llenarFormatos } from "@/features/formatos/actions";
import { solicitarFormulacion } from "@/features/formulacion/actions";
import { actualizarIdeaConAlcance } from "@/features/ideacion/actions";
import { useEspacioProyecto } from "@/features/proyectos/components/espacio-proyecto";

type Pieza = "idea" | "evaluacion" | "formatos" | "documento";

const ACCIONES: Record<Pieza, { texto: string; confirmar: string; enHugo: boolean; lanzar: (proyectoId: string) => Promise<void> }> = {
  idea: {
    texto: "Rehacer con el alcance nuevo",
    confirmar: "Hugo escribe otra versión de la idea con el alcance que confirmó el equipo. La versión de ahora se conserva y la nueva espera tu revisión.",
    enHugo: true,
    lanzar: actualizarIdeaConAlcance,
  },
  evaluacion: {
    texto: "Evaluar con el alcance nuevo",
    confirmar: "Hugo vuelve a revisar los requisitos con el alcance que confirmó el equipo. El resultado nuevo reemplaza al de ahora en esta página y espera tu revisión.",
    enHugo: false,
    // Se fuerza: el equipo ya vio que el alcance cambió y pidió evaluar otra vez.
    lanzar: async (proyectoId) => void (await solicitarEvaluacion(proyectoId, { forzar: true })),
  },
  formatos: {
    texto: "Llenar otra vez",
    confirmar: "Hugo vuelve a llenar todos los formatos de esta etapa. Lo que hayan escrito a mano en ellos queda en la versión anterior del expediente y no pasa a la nueva.",
    enHugo: false,
    lanzar: llenarFormatos,
  },
  documento: {
    texto: "Redactar con el alcance nuevo",
    confirmar: "Hugo redacta otra versión del documento técnico a partir de la de ahora, con el alcance que confirmó el equipo. La nueva espera tu revisión.",
    enHugo: true,
    lanzar: (proyectoId) => solicitarFormulacion({ proyectoId, indicaciones: "Ponlo al día con el alcance que confirmó el equipo y conserva lo demás." }),
  },
};

/** Rehace con el alcance vigente una pieza que se hizo con el anterior. */
export function BotonActualizarPieza({ proyectoId, pieza }: { proyectoId: string; pieza: Pieza }) {
  const espacio = useEspacioProyecto();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { texto, confirmar, enHugo, lanzar } = ACCIONES[pieza];

  const actualizar = () => {
    if (!window.confirm(confirmar)) return;
    setError(null);
    iniciar(async () => {
      try {
        await lanzar(proyectoId);
        if (enHugo) espacio?.abrirPanelHugo();
      } catch {
        // En producción el motivo no llega al navegador: se dice qué mirar.
        setError("No se pudo pedir a Hugo. Mira si ya está trabajando en esto o intenta de nuevo.");
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={actualizar} disabled={pendiente} className={BOTON_AGENTE.primario}>
        {pendiente ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
        {pendiente ? "Pidiendo…" : texto}
      </button>
      {error && <ErrorAgente>{error}</ErrorAgente>}
    </div>
  );
}
