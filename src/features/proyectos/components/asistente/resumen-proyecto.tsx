import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { textoMunicipios } from "@/features/catalogos/divipola";
import { ETAPAS_INICIALES } from "../../estados";
import { FASES_PROYECTO } from "@/features/catalogos/fases";
import { NOMBRES_LINEA_INVERSION } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES_PROYECTO } from "@/features/catalogos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES_PROYECTO } from "@/features/catalogos/origenes";
import { TIPOLOGIAS } from "@/features/catalogos/tipologias";
import { TIPOS_INTERVENCION } from "@/features/catalogos/tipos-intervencion";
import type { CampoAsistente, DatosAsistente, MarcasAsistente } from "./formulario";

type CampoTexto = Exclude<CampoAsistente, "municipios">;

/** Campos obligatorios del paso 1 y paso 2 para medir el progreso en el resumen. En ideación no se pide la clasificación normativa. */
const CAMPOS_OBLIGATORIOS: CampoTexto[] = ["estado", "origen", "modalidad", "opcion", "fase", "lineaInversion", "tipoIntervencion", "nombre", "entidad"];
const CAMPOS_OBLIGATORIOS_IDEACION: CampoTexto[] = ["estado", "origen", "nombre", "descripcion"];

/** Progreso de campos clave diligenciados en la ficha actual. */
export function progresoFicha(datos: DatosAsistente) {
  const obligatorios = datos.estado === "ideacion" ? CAMPOS_OBLIGATORIOS_IDEACION : CAMPOS_OBLIGATORIOS;
  const completados = obligatorios.filter((c) => Boolean(datos[c]?.trim())).length;
  return {
    completados,
    total: obligatorios.length,
    lista: completados >= obligatorios.length,
  };
}

function etiquetaFuente(fuente: string | undefined): string | undefined {
  if (!fuente || fuente === "Tu respuesta") return undefined;
  return fuente;
}

/** Resumen progresivo de lo diligenciado, evitando filas vacías al comenzar. */
export function ResumenProyecto({
  datos,
  documentos,
  entidadNacional,
  editable,
  marcas,
  enConversacion = false,
  ocupado = false,
  onEditarDatos,
}: {
  datos: DatosAsistente;
  documentos: number;
  entidadNacional: string | undefined;
  editable: boolean;
  marcas?: MarcasAsistente;
  enConversacion?: boolean;
  ocupado?: boolean;
  onEditarDatos: () => void;
}) {
  const ubicacion = [textoMunicipios(datos.departamento, datos.municipios), datos.departamento].filter(Boolean).join(", ");
  const { completados, total, lista } = progresoFicha(datos);
  const porcentaje = Math.round((completados / total) * 100);

  const filas: [string, string | undefined, string?][] = [
    ["Etapa", datos.estado ? ETAPAS_INICIALES[datos.estado].nombre : undefined],
    ["Origen", datos.origen ? ORIGENES_PROYECTO[datos.origen].nombre : undefined],
    ["Formuló", datos.origen === "externo" ? (datos.formuladoPor ?? undefined) : undefined],
    ["Modalidad", datos.modalidad ? MODALIDADES_PROYECTO[datos.modalidad].nombre : undefined, marcas?.modalidad],
    ["Opción", datos.opcion ? OPCIONES_VINCULACION[datos.opcion].nombre : undefined, marcas?.opcion],
    ["Fase de presentación", datos.fase ? FASES_PROYECTO[datos.fase].nombre : undefined, marcas?.fase],
    ["Línea", datos.lineaInversion ? NOMBRES_LINEA_INVERSION[datos.lineaInversion] : undefined, marcas?.lineaInversion],
    ["Intervención", datos.tipoIntervencion ? TIPOS_INTERVENCION[datos.tipoIntervencion].nombre : undefined, marcas?.tipoIntervencion],
    ["Tipología", datos.tipologia ? TIPOLOGIAS[datos.tipologia].nombre : undefined, marcas?.tipologia],
    ["Nombre", datos.nombre, marcas?.nombre],
    ["BPIN", datos.bpin, marcas?.bpin],
    ["Beneficiaria", datos.entidad, marcas?.entidad],
    ["Contribuyente", datos.contribuyente ?? undefined, marcas?.contribuyente],
    ["Entidad nacional", entidadNacional],
    ["Ubicación", ubicacion, marcas?.municipios ?? marcas?.departamento],
    ["Documentos", documentos > 0 ? String(documentos) : undefined],
  ].filter(([, valor]) => Boolean(valor?.trim())) as [string, string, string?][];

  const fuenteDescripcion = etiquetaFuente(marcas?.descripcion);

  return (
    <section className="space-y-4 rounded-[22px] border border-slate-200/90 bg-white p-4 shadow-[0_0_0_1px_rgb(15_23_42/0.04),0_10px_28px_rgb(15_23_42/0.05)] dark:border-white/10 dark:bg-[#121824]">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {enConversacion ? "Ficha del proyecto" : "Resumen"}
          </h2>
          <div className="flex items-center gap-2">
            {!enConversacion && editable && (
              <button
                type="button"
                onClick={onEditarDatos}
                className="text-[11px] font-medium text-azul-marca hover:underline dark:text-azul-claro-marca"
              >
                Editar
              </button>
            )}
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums",
                lista
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300",
              )}
            >
              {enConversacion ? (lista ? "Completa" : `${completados} de ${total} claves`) : `${completados}/${total}`}
            </span>
          </div>
        </div>
        {enConversacion && (
          <div
            aria-hidden="true"
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"
          >
            <div
              className={cn(
                "h-full rounded-full transition-all duration-300",
                lista ? "bg-emerald-500" : "bg-azul-marca",
              )}
              style={{ width: `${porcentaje}%` }}
            />
          </div>
        )}
      </div>

      {filas.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {enConversacion
            ? "A medida que converses con Hugo, aquí verás los datos que vaya reuniendo para tu ficha."
            : "Completa los primeros campos para ver aquí la ficha resumida del proyecto."}
        </p>
      ) : (
        <dl className="space-y-2.5 text-sm">
          {filas.map(([etiqueta, valor, fuente]) => {
            const notaFuente = etiquetaFuente(fuente);
            return (
              <div key={etiqueta} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3">
                <dt className="text-xs text-slate-500 dark:text-slate-400">{etiqueta}</dt>
                <dd className="break-words text-xs font-medium text-slate-900 dark:text-slate-100">
                  {valor}
                  {notaFuente && (
                    <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{notaFuente}</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}

      {enConversacion && (
        <>
          <div className="space-y-1.5 border-t border-slate-100 pt-3.5 dark:border-white/8">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-medium text-slate-700 dark:text-slate-200">Problema y alcance</h3>
              {fuenteDescripcion && (
                <span className="text-[11px] text-muted-foreground">{fuenteDescripcion}</span>
              )}
            </div>
            <p
              className={cn(
                "scroll-sutil max-h-44 overflow-y-auto pr-1 text-xs leading-relaxed whitespace-pre-line break-words",
                datos.descripcion
                  ? "text-slate-600 dark:text-slate-300"
                  : "text-slate-400 dark:text-slate-500",
              )}
            >
              {datos.descripcion || "Aquí se irá redactando la necesidad, los beneficiarios y el alcance del proyecto."}
            </p>
          </div>

          <div
            className={cn(
              "space-y-2.5 rounded-xl border p-3.5 transition-colors",
              lista
                ? "border-blue-200/90 bg-blue-50/75 dark:border-blue-500/30 dark:bg-blue-950/35"
                : "border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.03]",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Siguiente paso
              </span>
              {lista && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-azul-marca dark:text-azul-claro-marca">
                  <CheckCircle2 size={12} />
                  Lista
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {lista
                ? "Ya tienes los datos clave. Revisa la ficha completa para ajustar lo que necesites y crear el proyecto."
                : "Cuando termines con Hugo, pasa a revisar la ficha para completar detalles y crear el proyecto."}
            </p>
            <Button
              type="button"
              variant={lista ? "default" : "secondary"}
              disabled={ocupado}
              onClick={onEditarDatos}
              className={cn(
                "h-9 w-full justify-between px-4",
                !lista && "border border-blue-200/80 dark:border-blue-500/30",
              )}
            >
              <span>Revisar ficha</span>
              <ArrowRight size={15} />
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
