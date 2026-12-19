import { CheckCircle2, CircleAlert, Info } from "lucide-react";
import { PedirleAHugo } from "@/features/proyectos/components/pedirle-a-hugo";
import type { RevisionRadicacion } from "../domain/controles";
import { BotonDeclararListo } from "./boton-declarar-listo";
import { ExcepcionesRequisitos } from "./excepciones-requisitos";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";

/**
 * Los controles de radicación del proyecto y, en formulación, el paso para
 * declararlo listo. Cada control que no pasa dice qué falta y, si Hugo puede
 * resolverlo, lleva **Pedirle a Hugo**. Un aviso se muestra sin bloquear.
 * `editable` es false fuera de formulación: queda para consulta.
 */
export function PanelRadicacion({
  proyectoId,
  revision,
  editable,
}: {
  proyectoId: string;
  revision: RevisionRadicacion;
  editable: boolean;
}) {
  const pendientes = revision.bloqueos.length;
  return (
    <div className={`${TARJETA} space-y-4`}>
      <ul className="space-y-3">
        {revision.controles.map((c) => (
          <li key={c.codigo} className="flex items-start gap-2.5">
            {c.cumple ? (
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : c.aviso ? (
              <Info size={16} className="mt-0.5 shrink-0 text-slate-400 dark:text-slate-500" />
            ) : (
              <CircleAlert size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{c.titulo}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{c.detalle}</p>
              {c.excepciones && <ExcepcionesRequisitos proyectoId={proyectoId} excepciones={c.excepciones} editable={editable} />}
            </div>
            {editable && !c.cumple && c.pedido && <PedirleAHugo pedido={c.pedido} />}
          </li>
        ))}
      </ul>
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {pendientes === 0
              ? "Pasa todos los controles. Declararlo listo lo mueve a Listo para radicar."
              : `${pendientes === 1 ? "Falta un control" : `Faltan ${pendientes} controles`} para declararlo listo.`}
          </p>
          <BotonDeclararListo proyectoId={proyectoId} bloqueado={pendientes > 0} />
        </div>
      )}
    </div>
  );
}
