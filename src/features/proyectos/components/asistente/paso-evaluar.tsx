import { FileCheck2, Loader2, Sparkles } from "lucide-react";
import { IconoDrive } from "@/features/expediente/components/icono-drive";
import { textoMunicipios } from "@/features/catalogos/divipola";
import { columnaDe } from "../../domain/estados";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES_PROYECTO } from "@/features/catalogos/origenes";
import { TIPOLOGIAS } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import type { CarpetaDriveBorrador } from "@/features/expediente/schemas";
import type { DocumentoVisor } from "@/features/expediente/types";
import type { DatosAsistente } from "./formulario";
import { ListaDocumentos } from "./lista-documentos";

export function PasoEvaluar({
  evaluaAlTerminar,
  ideaAlTerminar,
  datos,
  proyectoId,
  documentos,
  carpetaDrive,
  sincronizandoDrive,
  entidadNacional,
  onGestionarDocumentos,
}: {
  evaluaAlTerminar: boolean;
  ideaAlTerminar: boolean;
  datos: DatosAsistente;
  proyectoId: string | null;
  documentos: DocumentoVisor[];
  carpetaDrive?: CarpetaDriveBorrador | null;
  sincronizandoDrive?: boolean;
  entidadNacional: string | undefined;
  onGestionarDocumentos: () => void;
}) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Revisión final antes de continuar</h2>
        <p className="text-xs text-muted-foreground">Confirma los datos del proyecto y el expediente cargado.</p>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-slate-50/70 p-4 dark:bg-white/[0.03]">
        <div>
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100">{datos.nombre}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span>{datos.entidad}</span>
            {textoMunicipios(datos.departamento, datos.municipios) && <span>{textoMunicipios(datos.departamento, datos.municipios)}</span>}
            {datos.departamento && <span>{datos.departamento}</span>}
            {datos.bpin?.trim() && <span>BPIN {datos.bpin.trim()}</span>}
          </p>
        </div>

        <div className="grid gap-x-4 gap-y-2 border-t border-border/70 pt-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-muted-foreground">Etapa: </span>
            <span className="font-medium text-slate-900 dark:text-slate-100">{columnaDe(datos.estado).titulo}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Origen: </span>
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {datos.origen ? ORIGENES_PROYECTO[datos.origen].nombre : ""}
              {datos.origen === "externo" && datos.formuladoPor?.trim() ? `, ${datos.formuladoPor.trim()}` : ""}
            </span>
          </div>
          {datos.estado !== "ideacion" && (
            <>
              <div>
                <span className="text-muted-foreground">Modalidad: </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {datos.modalidad ? MODALIDADES_PROYECTO[datos.modalidad].nombre : ""}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Opción y fase de presentación: </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {datos.opcion ? OPCIONES_VINCULACION[datos.opcion].nombre : ""},{" "}
                  {datos.fase ? FASES_PROYECTO[datos.fase].nombre : ""}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Línea: </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : ""}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Intervención: </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {datos.tipoIntervencion ? TIPOS_INTERVENCION[datos.tipoIntervencion].nombre : ""}
                </span>
              </div>
            </>
          )}
          {datos.tipologia && (
            <div>
              <span className="text-muted-foreground">Tipología: </span>
              <span className="font-medium text-slate-900 dark:text-slate-100">{TIPOLOGIAS[datos.tipologia].nombre}</span>
            </div>
          )}
          {entidadNacional && (
            <div className="sm:col-span-2">
              <span className="text-muted-foreground">Entidad nacional competente: </span>
              <span className="font-medium text-slate-900 dark:text-slate-100">{entidadNacional}</span>
            </div>
          )}
        </div>

        {datos.descripcion?.trim() && (
          <p className="line-clamp-3 border-t border-border/70 pt-2.5 text-xs text-slate-600 dark:text-slate-300">
            {datos.descripcion.trim()}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
            <FileCheck2 size={14} />
            Expediente ({documentos.length} {documentos.length === 1 ? "documento" : "documentos"})
          </span>
          <button
            type="button"
            onClick={onGestionarDocumentos}
            className="text-xs font-medium text-azul-marca hover:underline dark:text-azul-claro-marca"
          >
            Gestionar documentos
          </button>
        </div>
        {carpetaDrive && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-xs dark:bg-white/[0.03]">
            <IconoDrive className="size-3.5" />
            <span className="truncate font-medium text-slate-800 dark:text-slate-100">{carpetaDrive.nombre}</span>
            {sincronizandoDrive && (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                <Loader2 size={12} className="animate-spin" />
                Copiando desde Drive
              </span>
            )}
          </div>
        )}
        {proyectoId && <ListaDocumentos proyectoId={proyectoId} documentos={documentos} alturaMaxima="max-h-64" />}
      </div>

      <div
        className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
          evaluaAlTerminar || ideaAlTerminar
            ? "border-azul-marca/25 bg-azul-marca/5 text-slate-700 dark:border-azul-claro-marca/30 dark:bg-azul-claro-marca/10 dark:text-slate-200"
            : "border-border bg-slate-50 text-muted-foreground dark:bg-white/[0.03]"
        }`}
      >
        <Sparkles size={15} className="mt-0.5 shrink-0 text-azul-marca dark:text-azul-claro-marca" />
        <p>
          {evaluaAlTerminar
            ? "Al pulsar Evaluar completitud, la IA contrasta los documentos cargados contra los requisitos normativos en segundo plano y abre la vista del proyecto."
            : ideaAlTerminar
              ? "Todo proyecto empieza en Ideación. Al pulsar Armar la idea con Hugo, Hugo arma el perfil con el expediente cargado y lo valida. Si el material lo sostiene, te propone aprobarlo y pasar a Estructuración."
              : datos.estado === "ideacion"
                ? "El proyecto queda en Ideación. Hugo arma la idea contigo y, cuando la apruebes, lo pasas a Estructuración. Ahí eliges la clasificación normativa y Hugo evalúa el expediente."
                : "Aún no hay documentos en el expediente. Puedes abrir el proyecto ahora y subirlos cuando los tengas listos."}
        </p>
      </div>
    </div>
  );
}
