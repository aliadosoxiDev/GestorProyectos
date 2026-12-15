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

/** Resumen progresivo de lo diligenciado, evitando filas vacías al comenzar. */
export function ResumenProyecto({
  datos,
  documentos,
  entidadNacional,
  editable,
  marcas,
  onEditarDatos,
}: {
  datos: DatosAsistente;
  documentos: number;
  entidadNacional: string | undefined;
  editable: boolean;
  marcas?: MarcasAsistente;
  onEditarDatos: () => void;
}) {
  const ubicacion = [textoMunicipios(datos.departamento, datos.municipios), datos.departamento].filter(Boolean).join(", ");
  const obligatorios = datos.estado === "ideacion" ? CAMPOS_OBLIGATORIOS_IDEACION : CAMPOS_OBLIGATORIOS;
  const completados = obligatorios.filter((c) => Boolean(datos[c]?.trim())).length;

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

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121824]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-medium text-slate-700 dark:text-slate-200">Resumen</h2>
        <div className="flex items-center gap-2">
          {editable && (
            <button
              type="button"
              onClick={onEditarDatos}
              className="text-[11px] font-medium text-azul-marca hover:underline dark:text-azul-claro-marca"
            >
              Editar
            </button>
          )}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {completados}/{obligatorios.length}
          </span>
        </div>
      </div>

      {filas.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Completa los primeros campos para ver aquí la ficha resumida del proyecto.
        </p>
      ) : (
        <dl className="space-y-2 text-sm">
          {filas.map(([etiqueta, valor, fuente]) => (
            <div key={etiqueta} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3">
              <dt className="text-xs text-slate-500 dark:text-slate-400">{etiqueta}</dt>
              <dd className="break-words text-xs font-medium text-slate-900 dark:text-slate-100">
                {valor}
                {fuente && <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{fuente}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
