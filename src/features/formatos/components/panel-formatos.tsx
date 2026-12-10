import { AlertCircle, CheckCircle2, CircleDashed, Download, Loader2, PencilLine } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import type { FormatoLlenado } from "@/db/schema";
import { IconoDocumento } from "@/components/icono-documento";
import { FORMATOS, type FormatoDiferido, type IdFormato } from "../catalogo";
import { formatosEnProceso } from "../estados";
import { LlenarFormatos } from "./llenar-formatos";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";

type FormatoConDocumento = FormatoLlenado & { documento: { id: string; nombre: string } | null };

const nombreDe = (id: string) => FORMATOS[id as IdFormato]?.nombre ?? id;

/**
 * Los formatos de la ART que Hugo llena con la idea aprobada para empezar el
 * expediente: cuáles quedaron completos, cuáles son borradores con datos por
 * conseguir y cuáles se llenan más adelante.
 */
export function PanelFormatos({
  proyectoId,
  formatos,
  diferidos,
  ideaAprobada,
  mostrarAccion = true,
}: {
  proyectoId: string;
  formatos: FormatoConDocumento[];
  diferidos: FormatoDiferido[];
  ideaAprobada: boolean;
  mostrarAccion?: boolean;
}) {
  if (!ideaAprobada) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Cuando apruebes la idea, Hugo llena con ella los formatos de la ART que aplican al proyecto (plantilla MGA, matriz de riesgos,
        carta y certificados) y los deja en el expediente.
      </p>
    );
  }

  const enProceso = formatosEnProceso(formatos);
  const completos = formatos.filter((f) => f.estado === "listo" && f.pendientes.length === 0).length;
  const borradores = formatos.filter((f) => f.estado === "listo" && f.pendientes.length > 0).length;

  return (
    <div className={`${TARJETA} space-y-4`}>
      <AutoRefresco activo={enProceso} cadaMs={4000} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {formatos.length === 0
            ? "Hugo todavía no ha llenado los formatos con la idea aprobada."
            : enProceso
              ? "Hugo está llenando los formatos con la idea aprobada. Cada uno queda en el expediente al terminar."
              : `${completos} completos y ${borradores} borradores con datos por conseguir. Están en el expediente.`}
        </p>
        {mostrarAccion && !enProceso && <LlenarFormatos proyectoId={proyectoId} primeraVez={formatos.length === 0} />}
      </div>

      {formatos.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {formatos.map((f) => (
            <FilaFormato key={f.id} proyectoId={proyectoId} formato={f} />
          ))}
        </ul>
      )}

      {diferidos.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-white/5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Se llenan más adelante</p>
          <ul className="space-y-1">
            {diferidos.map((d) => (
              <li key={d.nombre} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                <CircleDashed size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <span>
                  <span className="font-medium">{d.nombre}.</span> {d.motivo}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function FilaFormato({ proyectoId, formato }: { proyectoId: string; formato: FormatoConDocumento }) {
  const archivo = FORMATOS[formato.formato as IdFormato]?.archivo ?? "docx";
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <IconoDocumento nombre={`x.${archivo}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{nombreDe(formato.formato)}</p>
          <Estado formato={formato} />
        </div>
        {formato.documento && (
          <a
            href={`/api/proyectos/${proyectoId}/documentos/${formato.documento.id}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
            title={`Descargar ${formato.documento.nombre}`}
          >
            <Download size={13} />
            Descargar
          </a>
        )}
      </div>
      {formato.estado === "listo" && formato.pendientes.length > 0 && (
        <details className="group ml-9">
          <summary className="cursor-pointer list-none text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
            Ver lo que falta
          </summary>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-slate-600 dark:text-slate-300">
            {formato.pendientes.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function Estado({ formato }: { formato: FormatoConDocumento }) {
  const clase = "mt-0.5 flex items-center gap-1.5 text-xs";
  switch (formato.estado) {
    case "pendiente":
    case "llenando":
      return (
        <p className={`${clase} text-slate-500 dark:text-slate-400`}>
          <Loader2 size={12} className="animate-spin" />
          {formato.estado === "pendiente" ? "En cola" : "Hugo lo está llenando"}
        </p>
      );
    case "fallido":
      return (
        <p className={`${clase} text-red-700 dark:text-red-300`}>
          <AlertCircle size={12} className="shrink-0" />
          No se pudo llenar. {formato.error ?? ""}
        </p>
      );
    case "listo":
      return formato.pendientes.length === 0 ? (
        <p className={`${clase} text-emerald-700 dark:text-emerald-300`}>
          <CheckCircle2 size={12} />
          Completo
        </p>
      ) : (
        <p className={`${clase} text-amber-700 dark:text-amber-300`}>
          <PencilLine size={12} />
          Borrador, {formato.pendientes.length === 1 ? "falta 1 dato" : `faltan ${formato.pendientes.length} datos`}
        </p>
      );
  }
}
