import { AlertCircle, CheckCircle2, Circle, Download, ExternalLink, FileCode2, Loader2, PencilLine, ShieldAlert, ShieldCheck } from "lucide-react";
import { AutoRefresco } from "@/components/auto-refresco";
import { CLASE_TARJETA_HUGO, HaloHugo } from "@/components/hugo-identidad";
import { OrbeHugo } from "@/components/orbe-hugo";
import type { Formulacion, SeveridadObservacion, ValidacionFormulacion } from "@/db/schema";
import { BotonAbrirHugo } from "@/features/proyectos/components/espacio-proyecto";
import { BotonRedactarHugo } from "./agente-formulacion";
import { capituloPorId } from "../capitulos";
import { formulacionEnProceso, formulacionVencida, PASOS_EN_PROCESO, PASOS_FORMULACION } from "../estados";
import { MAX_RONDAS } from "../validacion";

const TARJETA = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121824]";
const BOTON =
  "inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10";

/**
 * El documento técnico: lanzarlo, seguir a los agentes mientras trabajan y
 * revisar el PDF. `editable` es false fuera de formulación: queda para consulta.
 */
export function PanelFormulacion({
  proyectoId,
  formulacion,
  editable,
}: {
  proyectoId: string;
  formulacion: Formulacion | undefined;
  editable: boolean;
}) {
  if (!formulacion) {
    if (!editable) return <p className="text-sm text-slate-500 dark:text-slate-400">Hugo no ha redactado el documento técnico de este proyecto.</p>;
    return (
      <div className={`${CLASE_TARJETA_HUGO} space-y-4 p-5`}>
        <HaloHugo className="opacity-35 dark:opacity-75" />
        <div className="flex items-start gap-3">
          <OrbeHugo className="mt-0.5 size-7 shrink-0" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Agente formulador de Hugo</p>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Redacta el documento técnico con la estructura de la plantilla de la MGA a partir del expediente, la idea aprobada y la
              evaluación. Un segundo agente lo valida y arma el PDF.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <BotonRedactarHugo proyectoId={proyectoId} />
        </div>
      </div>
    );
  }

  if (formulacionVencida(formulacion)) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-950/40">
        <p className="flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Hugo dejó de avanzar hace más de una hora. Reinicia la redacción para volver a intentarlo.</span>
        </p>
        {editable && <BotonAbrirHugo etiqueta="Reiniciar en Agente formulador" conOrbe />}
      </div>
    );
  }

  if (formulacionEnProceso(formulacion.estado)) return <EnProceso formulacion={formulacion} />;

  if (formulacion.estado === "fallida" || !formulacion.documento || !formulacion.validacion || !formulacion.pdfPath) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-950/40">
        <p className="flex items-start gap-2.5 text-sm text-red-800 dark:text-red-200">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>La redacción falló: {formulacion.error ?? "ocurrió un error inesperado."}</span>
        </p>
        {editable && <BotonAbrirHugo etiqueta="Reintentar en Agente formulador" conOrbe />}
      </div>
    );
  }

  const base = `/api/proyectos/${proyectoId}/formulaciones/${formulacion.id}`;
  return (
    <div className="space-y-4">
      <Encabezado formulacion={formulacion} />
      <Dictamen validacion={formulacion.validacion} rondas={formulacion.rondas} />

      <div className={`${TARJETA} space-y-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`${base}/pdf`} target="_blank" rel="noreferrer" className={BOTON}>
            <ExternalLink size={14} />
            Abrir PDF
          </a>
          <a href={`${base}/pdf?descargar`} className={BOTON}>
            <Download size={14} />
            Descargar PDF
          </a>
          <a href={`${base}/fuente`} className={BOTON}>
            <FileCode2 size={14} />
            Fuente LaTeX
          </a>
        </div>
        <iframe
          src={`${base}/pdf`}
          title="Documento técnico"
          className="h-[75vh] w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-black/20"
        />
      </div>

      {formulacion.documento.vacios.length > 0 && (
        <div className={`${TARJETA} space-y-2`}>
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Datos por confirmar</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Hugo no los encontró con una fuente. En el documento aparecen como por confirmar.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
            {formulacion.documento.vacios.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </div>
      )}

      {formulacion.documentosOmitidos.length > 0 && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          No cupieron en la llamada y Hugo no los leyó: {formulacion.documentosOmitidos.join(", ")}.
        </p>
      )}

      {formulacion.estado === "esperando_revision" && editable && (
        <div className={`${CLASE_TARJETA_HUGO} flex flex-wrap items-center justify-between gap-3 p-5`}>
          <HaloHugo className="opacity-25 dark:opacity-55" />
          <div className="flex items-center gap-2.5">
            <OrbeHugo className="size-6 shrink-0" />
            <p className="text-sm text-slate-700 dark:text-slate-200">
              Documento listo para tu revisión. Aprueba o pide ajustes en el Agente formulador.
            </p>
          </div>
          <BotonAbrirHugo etiqueta="Revisar en Agente formulador" variante="marca" conOrbe />
        </div>
      )}
    </div>
  );
}

function Encabezado({ formulacion }: { formulacion: Formulacion }) {
  const fecha = (formulacion.revisadaEn ?? formulacion.createdAt).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
  if (formulacion.estado === "aprobada") {
    return (
      <Aviso icono={<CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />}>
        Documento aprobado el {fecha}.{formulacion.comentarioRevision ? ` Comentario: ${formulacion.comentarioRevision}` : ""}
      </Aviso>
    );
  }
  if (formulacion.estado === "rechazada") {
    return (
      <Aviso icono={<PencilLine size={16} className="text-amber-600 dark:text-amber-400" />}>
        Se pidieron ajustes el {fecha}: {formulacion.comentarioRevision}
      </Aviso>
    );
  }
  return null;
}

function Aviso({ icono, children }: { icono: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
      <span className="mt-0.5 shrink-0">{icono}</span>
      <span>{children}</span>
    </p>
  );
}

function EnProceso({ formulacion }: { formulacion: Formulacion }) {
  const actual = PASOS_FORMULACION.indexOf(formulacion.estado as (typeof PASOS_FORMULACION)[number]);
  return (
    <div className={`${TARJETA} space-y-3`}>
      <AutoRefresco activo />
      <ol className="space-y-2">
        {PASOS_FORMULACION.map((paso, i) => {
          const hecho = actual > i;
          const activo = actual === i;
          return (
            <li key={paso} className="flex items-center gap-2 text-sm">
              {hecho ? (
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400" />
              ) : activo ? (
                <Loader2 size={16} className="animate-spin text-blue-600 dark:text-blue-400" />
              ) : (
                <Circle size={16} className="text-slate-300 dark:text-slate-600" />
              )}
              <span className={activo ? "font-medium text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}>
                {PASOS_EN_PROCESO[paso]}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        {formulacion.rondas > 1
          ? "El validador devolvió la primera versión. Hugo corrige los capítulos que observó."
          : formulacion.estado === "pendiente"
            ? "En cola."
            : "Redactar el documento completo toma varios minutos."}
      </p>
    </div>
  );
}

const ESTILO_SEVERIDAD: Record<SeveridadObservacion, string> = {
  alta: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300",
  media: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  baja: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300",
};

/** El dictamen del validador sobre la versión que llegó a revisión. */
function Dictamen({ validacion, rondas }: { validacion: ValidacionFormulacion; rondas: number }) {
  return (
    <div className={`${TARJETA} space-y-3`}>
      <div className="flex items-start gap-2">
        {validacion.pasa ? (
          <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />
        )}
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {validacion.pasa
              ? "El validador aprobó el documento."
              : `El validador no aprobó el documento después de ${rondas} de ${MAX_RONDAS} versiones. Revisa sus observaciones antes de decidir.`}
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300">{validacion.resumen}</p>
        </div>
      </div>
      {validacion.observaciones.length > 0 && (
        <ul className="space-y-2">
          {validacion.observaciones.map((o, i) => (
            <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-white/5">
              <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ESTILO_SEVERIDAD[o.severidad]}`}>{o.severidad}</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{capituloPorId(o.capitulo)?.titulo ?? "General"}</span>
              </div>
              <p className="text-slate-800 dark:text-slate-200">{o.detalle}</p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">{o.sugerencia}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
