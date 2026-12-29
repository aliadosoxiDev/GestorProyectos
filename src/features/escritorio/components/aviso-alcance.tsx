import type { ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { PiezaDelAlcance } from "@/db/schema";
import { BotonRevisado } from "@/features/alcance/components/boton-revisado";
import { DetalleDiferencia } from "@/features/alcance/components/detalle-diferencia";
import { resumenDiferencia } from "@/features/alcance/domain/alcance";
import { PIEZAS_DEL_ALCANCE } from "@/features/alcance/domain/atrasados";
import { BotonArmarModelo } from "@/features/mga/components/boton-armar-modelo";
import { BotonArmarPresupuesto } from "@/features/presupuesto/components/boton-armar";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { formatoFechaCorta } from "@/lib/formato";
import { YA_NO_SE_REHACE } from "../domain/aviso-alcance";
import type { VistaAvisoAlcance } from "../server/obtener-aviso-alcance";
import { BotonActualizarPieza } from "./boton-actualizar-pieza";

const ENLACE = "font-medium underline underline-offset-2";

/** El botón que ya usa cada carpeta para rehacer la pieza, o el del aviso si no tiene. */
function Actualizar({ pieza, proyectoId }: { pieza: PiezaDelAlcance; proyectoId: string }) {
  if (pieza === "presupuesto") return <BotonArmarPresupuesto proyectoId={proyectoId} rearmar />;
  if (pieza === "mga") return <BotonArmarModelo proyectoId={proyectoId} primeraVez={false} />;
  return <BotonActualizarPieza proyectoId={proyectoId} pieza={pieza} />;
}

/**
 * En la página de una pieza que se hizo con un alcance anterior: qué cambió
 * desde entonces y cómo ponerla al día. Nada se rehace solo, y si sale de otra
 * que también está atrás, manda primero a esa.
 */
export function AvisoAlcance({ aviso }: { aviso: VistaAvisoAlcance | null }) {
  if (!aviso) return null;
  const { proyectoId, pieza, hechoEn, cambios, paso } = aviso;
  const enlace = (p: PiezaDelAlcance): ReactNode => {
    const { nombre, carpeta, pieza: dentro } = PIEZAS_DEL_ALCANCE[p];
    return (
      <Link key={p} href={rutaEscritorio(proyectoId, carpeta, dentro)} className={ENLACE}>
        {nombre}
      </Link>
    );
  };

  return (
    <div role="status" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        <div className="min-w-0 space-y-2">
          <p className="font-medium">Cambió el alcance y esto es de antes, del {formatoFechaCorta(hechoEn)}. Puede traer sedes o cantidades viejas.</p>
          <ul className="space-y-2">
            {cambios.map((c) => (
              <li key={c.id}>
                <span className="block">
                  {c.resueltoEn && `${formatoFechaCorta(c.resueltoEn)}. `}
                  {c.motivo}
                </span>
                <details>
                  <summary className="cursor-pointer text-xs">{resumenDiferencia(c.diferencia)}</summary>
                  <div className="pt-2">
                    <DetalleDiferencia diferencia={c.diferencia} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
          {paso.tipo === "antes" && (
            <p className="flex flex-wrap gap-x-3">
              <span>Antes pon al día de donde sale, en este orden:</span>
              {paso.piezas.map(enlace)}
            </p>
          )}
          {paso.tipo === "aprobar_idea" && <p>Antes aprueba la idea nueva en {enlace("idea")}. De ahí salen estos datos.</p>}
          {paso.tipo === "cerrada" && <p>{YA_NO_SE_REHACE[pieza]}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-start justify-end gap-2">
        <BotonRevisado proyectoId={proyectoId} pieza={pieza} />
        {paso.tipo === "actualizar" && <Actualizar pieza={pieza} proyectoId={proyectoId} />}
      </div>
    </div>
  );
}
