import { AlertCircle, CheckCircle2, Circle, Download, ExternalLink, FileCode2, Info, Loader2, PencilLine } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { DictamenValidador } from "@/components/hugo/dictamen-validador";
import { CLASE_TARJETA_HUGO, HaloHugo } from "@/components/hugo/hugo-identidad";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import type { Formulacion } from "@/db/schema";
import { BotonAbrirHugo } from "@/features/proyectos/components/espacio-proyecto";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { detenerFormulacion } from "../actions";
import { BotonRearmarPdf } from "./boton-rearmar-pdf";
import { BotonRedactarHugo } from "./boton-redactar-hugo";
import { capituloPorId } from "../domain/capitulos";
import { dictamenVigente, formulacionEnProceso, formulacionVencida, PASOS_EN_PROCESO, PASOS_FORMULACION } from "../domain/estados";
import { MAX_RONDAS } from "../domain/validacion";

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
        {editable && <BotonAbrirHugo etiqueta="Reiniciar con Hugo" conOrbe />}
      </div>
    );
  }

  if (formulacionEnProceso(formulacion.estado)) return <EnProceso formulacion={formulacion} />;

  if (formulacion.estado === "fallida" && formulacion.error === DETENIDO_POR_EL_EQUIPO) {
    return (
      <div className={`${TARJETA} flex flex-wrap items-center justify-between gap-3`}>
        <p className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <Info size={16} className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
          <span>
            El equipo detuvo la redacción antes de terminar.
            {formulacion.basadaEn && " La próxima parte del documento anterior."}
          </span>
        </p>
        {editable && <BotonRedactarHugo proyectoId={proyectoId} />}
      </div>
    );
  }

  if (formulacion.estado === "fallida" || !formulacion.documento || !formulacion.validacion || !formulacion.pdfPath) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-950/40">
        <p className="flex items-start gap-2.5 text-sm text-red-800 dark:text-red-200">
          <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>La redacción falló: {formulacion.error ?? "ocurrió un error inesperado."}</span>
        </p>
        {editable && <BotonAbrirHugo etiqueta="Reintentar con Hugo" conOrbe />}
      </div>
    );
  }

  const base = `/api/proyectos/${proyectoId}/formulaciones/${formulacion.id}`;
  // Cada PDF rearmado cambia la URL: el visor lo vuelve a cargar en vez de mostrar el de antes.
  const pdf = `${base}/pdf?v=${formulacion.pdfDeEdicion}`;
  const vigente = dictamenVigente(formulacion);
  const pdfAtrasado = formulacion.pdfDeEdicion !== formulacion.edicionesDocumento;
  const pendiente = formulacion.estado === "esperando_revision" && (!vigente || pdfAtrasado);
  return (
    <div className="space-y-4">
      <Encabezado formulacion={formulacion} />
      {pendiente &&
        (formulacion.errorPdf || !pdfAtrasado ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-950/40">
            <p className="flex items-start gap-2.5 text-sm text-red-800 dark:text-red-200">
              <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-600 dark:text-red-400" />
              <span>
                {formulacion.errorPdf ?? "Falta validar esta edición."} {pdfAtrasado && "El PDF de abajo es anterior al cambio."}
                Solo se puede aprobar con el dictamen y el PDF de la misma edición.
              </span>
            </p>
            {editable && <BotonRearmarPdf proyectoId={proyectoId} formulacionId={formulacion.id} />}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <AutoRefresco activo />
            <Loader2 size={16} className="shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
            {vigente ? "Hugo está armando el nuevo PDF." : "Hugo está validando los cambios."} El PDF de abajo es anterior al cambio.
          </p>
        ))}
      {vigente && <DictamenValidador
        pasa={formulacion.validacion.pasa}
        etiquetaEstado={formulacion.validacion.pasa ? "Aprobado" : "No aprobado"}
        titulo={
          formulacion.validacion.pasa
            ? "El validador aprobó el documento."
            : `El validador no aprobó el documento después de ${formulacion.rondas} de ${MAX_RONDAS} versiones. Revisa sus observaciones antes de decidir.`
        }
        resumen={formulacion.validacion.resumen}
        observaciones={formulacion.validacion.observaciones.map((o) => ({
          severidad: o.severidad,
          contexto: capituloPorId(o.capitulo)?.titulo ?? "General",
          detalle: o.detalle,
          sugerencia: o.sugerencia,
        }))}
      />}

      <div className={`${TARJETA} space-y-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Edición {formulacion.pdfDeEdicion + 1}</span>
          <a href={pdf} target="_blank" rel="noreferrer" className={BOTON}>
            <ExternalLink size={14} />
            Abrir PDF
          </a>
          <a href={`${pdf}&descargar`} className={BOTON}>
            <Download size={14} />
            Descargar PDF
          </a>
          <a href={`${base}/fuente`} className={BOTON}>
            <FileCode2 size={14} />
            Fuente LaTeX
          </a>
        </div>
        <iframe
          src={pdf}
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

      {formulacion.estado === "esperando_revision" && editable && !pendiente && (
        <div className={`${CLASE_TARJETA_HUGO} flex flex-wrap items-center justify-between gap-3 p-5`}>
          <HaloHugo className="opacity-25 dark:opacity-55" />
          <div className="flex items-center gap-2.5">
            <OrbeHugo className="size-6 shrink-0" />
            <p className="text-sm text-slate-700 dark:text-slate-200">
              Documento listo para tu revisión. Aprueba o pide ajustes en el Agente formulador.
            </p>
          </div>
          <BotonAbrirHugo etiqueta="Revisar con Hugo" variante="marca" conOrbe />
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
      <div className="flex justify-end">
        <BotonDetener detener={detenerFormulacion.bind(null, formulacion.id)} />
      </div>
    </div>
  );
}
