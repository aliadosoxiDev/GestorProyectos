import { CheckCircle2, CircleDashed } from "lucide-react";
import { cn } from "@/lib/utils";
import { TextoConCitas } from "./cita-fuente";
import { CampoVivo } from "./edicion-en-vivo";
import { TARJETA_INTERNA } from "./estilos-perfil";

export function VistaClasificacion({
  modalidad,
  lineaInversion,
  tipoIntervencion,
  tipologia,
  fase,
  justificacion,
}: {
  modalidad: string | null;
  lineaInversion: string | null;
  tipoIntervencion: string | null;
  tipologia: string | null;
  fase: string | null;
  justificacion: string;
}) {
  const campos = [
    { nombre: "Modalidad", valor: modalidad },
    { nombre: "Línea de inversión", valor: lineaInversion },
    { nombre: "Tipo de intervención", valor: tipoIntervencion },
    { nombre: "Tipología", valor: tipologia },
    { nombre: "Fase de presentación", valor: fase },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {campos.map((campo) => (
          <div
            key={campo.nombre}
            className={cn(
              "rounded-xl border p-3.5",
              campo.valor
                ? "border-slate-200/80 bg-white dark:border-white/10 dark:bg-white/[0.03]"
                : "border-dashed border-slate-200 bg-slate-50/50 dark:border-white/10 dark:bg-transparent",
            )}
          >
            <dt className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{campo.nombre}</span>
              {campo.valor ? (
                <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CircleDashed size={13} className="text-slate-400" />
              )}
            </dt>
            <dd className={cn("mt-1 text-sm", campo.valor ? "font-medium text-slate-900 dark:text-slate-100" : "text-slate-400 dark:text-slate-500")}>
              {campo.valor ?? "Sin proponer"}
            </dd>
          </div>
        ))}
      </dl>

      <div className={TARJETA_INTERNA}>
        <h4 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">Justificación normativa</h4>
        <p className="mt-2 border-l-2 border-blue-500/40 pl-3.5 text-sm leading-relaxed text-slate-700 dark:border-blue-400/40 dark:text-slate-200">
          <CampoVivo campo="justificacion"><TextoConCitas texto={justificacion} /></CampoVivo>
        </p>
      </div>
    </div>
  );
}
