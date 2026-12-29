import { AlertCircle, CheckCircle2, ChevronDown, CircleDashed, Clock, Download, Loader2, PencilLine } from "lucide-react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { BotonDetener } from "@/components/hugo/boton-detener";
import { CLASE_TARJETA_HUGO } from "@/components/hugo/clase-tarjeta";
import { HaloHugo, MarcaHugo } from "@/components/hugo/hugo-identidad";
import { IconoDocumento } from "@/components/documentos/icono-documento";
import { OrbeHugo } from "@/components/hugo/orbe-hugo";
import { ThoughtLine } from "@/components/ui/thought-line";
import type { FormatoLlenado } from "@/db/schema";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { cn } from "@/lib/utils";
import { detenerFormatos } from "../actions";
import { FORMATOS, ordenarFormatos, type FormatoEnExpediente, type IdFormato } from "../domain/catalogo";
import { formatosEnProceso } from "../domain/estados";
import { nombreFormato as nombreDe, type FormatoPorLlenar } from "../domain/vista";
import { LlenarFormatos, RehacerFormato } from "./llenar-formatos";

type FormatoConDocumento = FormatoLlenado & { documento: { id: string; nombre: string } | null };

/**
 * Los formatos de la ART que Hugo llena para el expediente, cada uno en su
 * etapa: muestra en vivo cuál está diligenciando, el avance total, cuáles
 * quedaron completos y cuáles son borradores con datos por conseguir.
 */
export function PanelFormatos({
  proyectoId,
  formatos,
  diferidos,
  enExpediente,
  ideaAprobada,
  porLlenar,
  arrancando = false,
  certificadosAparte = false,
}: {
  proyectoId: string;
  formatos: FormatoConDocumento[];
  diferidos: FormatoPorLlenar[];
  /** Los que el equipo ya trajo: Hugo no los llena salvo que se lo pidan. */
  enExpediente: FormatoEnExpediente[];
  ideaAprobada: boolean;
  /** Si en la etapa actual hay formatos por llenar. */
  porLlenar: boolean;
  arrancando?: boolean;
  /** Los certificados de la entidad van en la sección Certificados, no aquí. */
  certificadosAparte?: boolean;
}) {
  if (!ideaAprobada) {
    return (
      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
        <OrbeHugo className="mt-0.5 size-4 shrink-0" />
        <p>
          Cuando apruebes la idea, Hugo llena los primeros formatos de la ART que aplican al proyecto y los deja en el expediente. Los que ya
          estén allí no los repite. La matriz de riesgos, la plantilla MGA y la carta las llena más adelante, cuando el proyecto tenga los datos.
          {certificadosAparte && " Los certificados de la entidad se redactan en la sección Certificados."}
        </p>
      </div>
    );
  }

  const ordenados = ordenarFormatos(formatos);
  const enProceso = formatosEnProceso(ordenados);
  const activo = enProceso || arrancando;
  const total = ordenados.length;
  const listos = ordenados.filter((f) => f.estado === "listo").length;
  const fallidos = ordenados.filter((f) => f.estado === "fallido").length;
  const terminados = listos + fallidos;
  const completos = ordenados.filter((f) => f.estado === "listo" && f.pendientes.length === 0).length;
  const borradores = ordenados.filter((f) => f.estado === "listo" && f.pendientes.length > 0).length;
  const llenando = ordenados.filter((f) => f.estado === "llenando");

  const etiquetaActiva =
    llenando.length === 1
      ? `Hugo está diligenciando ${nombreDe(llenando[0].formato)}…`
      : llenando.length > 1
        ? `Hugo está diligenciando ${llenando.length} formatos a la vez…`
        : "Hugo está preparando los formatos…";

  const porcentaje =
    total > 0 ? Math.min(100, Math.max(8, Math.round(((terminados + Math.max(1, llenando.length) * 0.35) / total) * 100))) : 12;

  // El llenado general solo arranca la cola. Después, cada formato se reintenta por separado para no rehacer los que ya están listos.
  const permitirLlenar = !activo && total === 0 && porLlenar;

  return (
    <div className={cn(CLASE_TARJETA_HUGO, "space-y-4 p-5")}>
      <AutoRefresco activo={activo} cadaMs={2500} />
      <HaloHugo visible className={activo ? "opacity-40 dark:opacity-80" : "opacity-20 dark:opacity-45"} />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <MarcaHugo />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Formatos ART
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activo ? (
              <span className="inline-flex items-center gap-1.5 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                <Loader2 size={12} className="animate-spin text-blue-600 dark:text-blue-400" />
                {total > 0 ? `${terminados} de ${total} listos` : "Preparando cola"}
              </span>
            ) : (
              total > 0 &&
              listos === total && (
                <span className="inline-flex items-center gap-1.5 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                  <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400" />
                  {listos} en el expediente
                </span>
              )
            )}
            {enProceso && <BotonDetener detener={detenerFormatos.bind(null, proyectoId)} />}
            {permitirLlenar && <LlenarFormatos proyectoId={proyectoId} />}
          </div>
        </div>

        {activo ? (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <ThoughtLine
                label={etiquetaActiva}
                working
                glyph="sparkle"
                glyphColor="#cf4931"
                showTimer
                collapsible={false}
                fontSize={14}
                className="font-medium text-slate-900 dark:text-slate-100"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cada documento se habilita para descargar apenas termina y queda guardado en el expediente.
              </p>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total || 1}
              aria-valuenow={terminados}
              aria-label="Avance del llenado de formatos"
              className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/75 dark:bg-white/10"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#cf4931] via-[#6a4ab0] to-[#2563eb] transition-all duration-700 ease-out"
                style={{ width: `${porcentaje}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {total === 0
              ? porLlenar
                ? "Hugo todavía no ha llenado los formatos de esta etapa."
                : "En esta etapa no hay formatos por llenar."
              : listos === total
                ? `${completos} ${completos === 1 ? "completo" : "completos"} y ${borradores} ${borradores === 1 ? "borrador" : "borradores"} con datos por conseguir. Están en el expediente.`
                : `${listos} de ${total} formatos quedaron listos en el expediente. Puedes reintentar los que faltan.`}
          </p>
        )}
      </div>

      {ordenados.length > 0 && (
        <ul className="space-y-1.5 pt-1">
          {ordenados.map((f) => (
            <FilaFormato key={f.id} proyectoId={proyectoId} formato={f} activo={activo} />
          ))}
        </ul>
      )}

      {enExpediente.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-white/5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Ya están en el expediente</p>
          <ul className="space-y-2">
            {enExpediente.map((e) => (
              <li key={e.formato} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{e.nombre}</p>
                  <ArchivosDelEquipo proyectoId={proyectoId} archivos={e.archivos} />
                </div>
                {!activo && <RehacerFormato proyectoId={proyectoId} formato={e.formato} modo="deTodosModos" />}
              </li>
            ))}
          </ul>
        </div>
      )}

      {diferidos.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-white/5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Se llenan más adelante o cuando los pidas</p>
          <ul className="space-y-1">
            {diferidos.map((d) => (
              <li key={d.nombre} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                <CircleDashed size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{d.nombre}.</span> {d.motivo}
                  {d.error && (
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {d.error === DETENIDO_POR_EL_EQUIPO ? d.error : `El último intento falló. ${d.error}`}
                    </span>
                  )}
                </span>
                {d.formato && !activo && <RehacerFormato proyectoId={proyectoId} formato={d.formato} modo="adelantar" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Los archivos del equipo que cumplen un formato. Una serie larga (una encuesta por municipio) va plegada. */
function ArchivosDelEquipo({ proyectoId, archivos }: { proyectoId: string; archivos: FormatoEnExpediente["archivos"] }) {
  const lista = (
    <ul className="mt-0.5 space-y-0.5 text-xs">
      {archivos.map((a) => (
        <li key={a.id}>
          <a
            href={`/api/proyectos/${proyectoId}/documentos/${a.id}`}
            title={`Descargar ${a.nombre}`}
            className="break-words text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
          >
            {a.nombre}
          </a>
        </li>
      ))}
    </ul>
  );
  if (archivos.length <= 2) return lista;
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 [&::-webkit-details-marker]:hidden">
        {archivos.length} archivos
        <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {lista}
    </details>
  );
}

function FilaFormato({ proyectoId, formato, activo }: { proyectoId: string; formato: FormatoConDocumento; activo: boolean }) {
  const archivo = FORMATOS[formato.formato as IdFormato]?.archivo ?? "docx";
  const llenando = formato.estado === "llenando";
  // Sin llenado en curso, un formato que no quedó listo (fallido o colgado) se reintenta desde su fila.
  const puedeRehacer = !activo;
  const reintentar = formato.estado !== "listo";

  return (
    <li
      className={cn(
        "space-y-2 rounded-xl px-3 py-2.5 transition-colors",
        llenando
          ? "border border-blue-200/80 bg-blue-50/60 shadow-2xs dark:border-blue-400/25 dark:bg-blue-500/10"
          : "border border-slate-200/70 bg-white/80 dark:border-white/8 dark:bg-white/[0.03]",
      )}
    >
      <div className="flex items-center gap-3">
        <IconoDocumento nombre={`x.${archivo}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{nombreDe(formato.formato)}</p>
          <Estado formato={formato} />
        </div>
        {(puedeRehacer || formato.documento) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {puedeRehacer && <RehacerFormato proyectoId={proyectoId} formato={formato.formato} modo={reintentar ? "reintentar" : "rehacer"} />}
            {formato.documento && (
              <a
                href={`/api/proyectos/${proyectoId}/documentos/${formato.documento.id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                title={`Descargar ${formato.documento.nombre}`}
              >
                <Download size={13} />
                Descargar
              </a>
            )}
          </div>
        )}
      </div>
      {formato.estado === "listo" && formato.pendientes.length > 0 && (
        <details className="group ml-9">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 [&::-webkit-details-marker]:hidden">
            Ver lo que falta
            <ChevronDown size={13} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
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
      return (
        <p className={`${clase} text-slate-500 dark:text-slate-400`}>
          <Clock size={12} className="shrink-0 text-slate-400 dark:text-slate-500" />
          En cola
        </p>
      );
    case "llenando":
      return (
        <p className={`${clase} font-medium text-blue-700 dark:text-blue-300`}>
          <OrbeHugo className="size-3.5" />
          <Loader2 size={11} className="shrink-0 animate-spin" />
          Hugo lo está llenando…
        </p>
      );
    case "fallido":
      if (formato.error === DETENIDO_POR_EL_EQUIPO) {
        return (
          <p className={`${clase} text-slate-500 dark:text-slate-400`}>
            <CircleDashed size={12} className="shrink-0" />
            {formato.error}
          </p>
        );
      }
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
