import { CircleAlert } from "lucide-react";
import { enumerar, formatoFechaCorta } from "@/lib/formato";
import type { VistaModelo } from "../server/obtener-vista-modelo";
import { BotonArmarModelo } from "./boton-armar-modelo";
import { TARJETA } from "./estilos";

const MOTIVOS = {
  aprobar_formulacion: "Al aprobar el documento técnico",
  declarar_listo: "Al declararlo listo",
  radicar: "Al radicarlo",
  responder_observaciones: "Al responder observaciones de la radicación",
} as const;

/** Lo que se ve mientras no hay modelo: de dónde sale y, si ya se puede, el botón para armarlo. */
export function SinModelo({ proyectoId, hayFuentes, editable }: { proyectoId: string; hayFuentes: boolean; editable: boolean }) {
  return (
    <div className={`${TARJETA} flex flex-wrap items-center justify-between gap-3`}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {!hayFuentes
          ? "Se arma solo al aprobar la idea, con lo que haya del documento técnico y del presupuesto."
          : `El modelo todavía no se ha armado. ${editable ? "Sale de la idea aprobada, el documento técnico y el presupuesto." : "Se puede armar en Estructuración o en Formulación."}`}
      </p>
      {editable && hayFuentes && <BotonArmarModelo proyectoId={proyectoId} primeraVez />}
    </div>
  );
}

/** Con qué se armó el modelo, sus fotos y si alguna fuente cambió después. */
export function CabeceraModelo({ proyectoId, vista, editable }: { proyectoId: string; vista: Pick<VistaModelo, "fila" | "versiones" | "desactualizado">; editable: boolean }) {
  const { fila, versiones, desactualizado } = vista;
  if (!fila) return null;
  return (
    <div className={`${TARJETA} flex flex-wrap items-start justify-between gap-3`}>
      <div className="min-w-0 space-y-1 text-sm text-slate-600 dark:text-slate-300">
        <p>
          Versión {fila.version}, actualizada el {formatoFechaCorta(fila.updatedAt)}. Armada con {fuentesTexto(fila.fuentes)}.
          {editable ? " Cambia cualquier texto, vínculo o cifra en su sitio, o pídeselo a Hugo en el chat." : " Se corrige en Estructuración y en Formulación."}
        </p>
        {versiones.length > 0 && (
          <p className="flex flex-wrap gap-x-3">
            {versiones.map((v) => (
              <span key={v.id}>
                Foto {MOTIVOS[v.motivo].toLowerCase()} (versión {v.version}, {formatoFechaCorta(v.creadaEn)})
              </span>
            ))}
          </p>
        )}
        {desactualizado && (
          <p className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
            <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            La idea, el documento técnico, el presupuesto o el alcance cambiaron después del último armado.
          </p>
        )}
      </div>
      {editable && <BotonArmarModelo proyectoId={proyectoId} primeraVez={false} />}
    </div>
  );
}

function fuentesTexto(fuentes: { ideacionId: string | null; formulacionId: string | null; presupuestoVersion: number | null; alcance?: string | null }) {
  const partes = [
    fuentes.ideacionId && "la idea aprobada",
    fuentes.formulacionId && "los árboles del documento técnico",
    fuentes.presupuestoVersion !== null && "el presupuesto",
    fuentes.alcance && "el alcance confirmado",
  ].filter((p): p is string => Boolean(p));
  return partes.length === 0 ? "lo que había" : enumerar(partes);
}
