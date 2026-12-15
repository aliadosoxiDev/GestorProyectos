import { useState } from "react";
import { ArrowRight, CheckCircle2, CircleDashed, Pencil } from "lucide-react";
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
import { progresoFicha, type CampoAsistente, type DatosAsistente, type MarcasAsistente } from "./formulario";

const etiquetas: Record<CampoAsistente, string> = {
  nombre: "Nombre del proyecto", estado: "Etapa", origen: "Origen", descripcion: "Problema y alcance",
  formuladoPor: "Formuló", modalidad: "Modalidad", opcion: "Opción", fase: "Fase de presentación",
  lineaInversion: "Línea de inversión", tipoIntervencion: "Tipo de intervención", tipologia: "Tipología",
  bpin: "BPIN", entidad: "Entidad beneficiaria", contribuyente: "Contribuyente",
  departamento: "Departamento", municipios: "Municipios",
};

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
  sugerencia,
  editar,
  consultar,
  ocupado = false,
  onEditarDatos,
}: {
  datos: DatosAsistente;
  documentos: number;
  entidadNacional: string | undefined;
  editable: boolean;
  marcas?: MarcasAsistente;
  sugerencia?: { nombre: string; usar: () => void };
  editar?: (campo: CampoAsistente) => void;
  consultar?: (etiqueta: string) => void;
  ocupado?: boolean;
  onEditarDatos: () => void;
}) {
  const ubicacion = [textoMunicipios(datos.departamento, datos.municipios), datos.departamento].filter(Boolean).join(", ");
  const [expandida, setExpandida] = useState(false);
  const { completados, total, lista, pendientes } = progresoFicha(datos);
  const filas: [CampoAsistente, string | undefined][] = [
    ["estado", datos.estado && ETAPAS_INICIALES[datos.estado].nombre],
    ["origen", datos.origen && ORIGENES_PROYECTO[datos.origen].nombre],
    ["formuladoPor", datos.origen === "externo" ? datos.formuladoPor : undefined],
    ["modalidad", datos.modalidad && MODALIDADES_PROYECTO[datos.modalidad].nombre],
    ["opcion", datos.opcion && OPCIONES_VINCULACION[datos.opcion].nombre],
    ["fase", datos.fase && FASES_PROYECTO[datos.fase].nombre],
    ["lineaInversion", datos.lineaInversion && NOMBRES_LINEA_INVERSION[datos.lineaInversion]],
    ["tipoIntervencion", datos.tipoIntervencion && TIPOS_INTERVENCION[datos.tipoIntervencion].nombre],
    ["tipologia", datos.tipologia && TIPOLOGIAS[datos.tipologia].nombre],
    ["bpin", datos.bpin], ["entidad", datos.entidad], ["contribuyente", datos.contribuyente],
    ["municipios", ubicacion],
  ];

  function lapiz(campo: CampoAsistente) {
    return editar && (
      <button type="button" disabled={ocupado} aria-label={`Editar ${etiquetas[campo]}`}
        onClick={() => editar(campo)}
        className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40 dark:hover:bg-white/10 dark:hover:text-blue-300">
        <Pencil size={14} />
      </button>
    );
  }

  function fuente(campo: keyof MarcasAsistente) {
    const nota = etiquetaFuente(marcas?.[campo] || (campo === "municipios" ? marcas?.departamento : undefined));
    return nota && <span className="block text-xs font-normal text-muted-foreground">{nota}</span>;
  }

  return (
    <section className={cn("rounded-2xl border bg-white shadow-xs dark:bg-[#121824]", editar && "flex h-full min-h-0 flex-col")}>
      <header className="space-y-3 border-b p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">{editar ? "Ficha del proyecto" : "Resumen"}</h2>
          {!editar && editable && <button type="button" className="text-xs underline" onClick={onEditarDatos}>Editar</button>}
          <span role="status" className="text-xs tabular-nums text-muted-foreground">{completados} de {total} datos</span>
        </div>
        {editar && (
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div className={cn("h-full rounded-full motion-safe:transition-[width] duration-200", lista ? "bg-emerald-500" : "bg-azul-marca")}
              style={{ width: `${100 * completados / total}%` }} />
          </div>
        )}
      </header>
      <div className="scroll-sutil min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm [overflow-wrap:anywhere]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 key={datos.nombre} className="text-lg leading-snug font-semibold motion-safe:animate-in motion-safe:fade-in">
              {datos.nombre || "Proyecto sin nombre"}
            </h3>
            {fuente("nombre")}
          </div>
          {lapiz("nombre")}
        </div>
        {sugerencia && (
          <div className="space-y-2 rounded-xl bg-blue-50 p-3 dark:bg-blue-950/40">
            <h3 className="text-xs font-semibold">Nombre sugerido en la conversación</h3>
            <p>{sugerencia.nombre}</p>
            <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={sugerencia.usar}>
              Usar este nombre
            </Button>
          </div>
        )}
        {editar && pendientes.length > 0 && (
          <div className="space-y-1 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
            <h3 className="mb-2 text-xs font-semibold">Por completar o corregir</h3>
            {pendientes.map((campo) => (
              <div key={campo} className="flex items-center gap-2">
                <CircleDashed className="shrink-0 text-muted-foreground" size={15} />
                <button type="button" disabled={ocupado} onClick={() => editar(campo)}
                  className="flex-1 py-1 text-left text-[13px] hover:underline">{etiquetas[campo]}</button>
                <button type="button" disabled={ocupado} onClick={() => consultar?.(etiquetas[campo])}
                  aria-label={`Consultar con Hugo sobre ${etiquetas[campo]}`}
                  className="shrink-0 py-1 text-xs font-medium text-azul-marca hover:underline dark:text-blue-300">Con Hugo</button>
              </div>
            ))}
          </div>
        )}
        <dl className="space-y-1.5">
          {filas.map(([campo, valor]) => valor?.trim() && (
            <div key={campo} className="flex items-start gap-2">
              <dt className="w-1/3 py-1 text-[13px] text-muted-foreground">{campo === "municipios" ? "Ubicación" : etiquetas[campo]}</dt>
              <dd key={valor} className="flex-1 py-1 font-medium motion-safe:animate-in motion-safe:fade-in">{valor}{fuente(campo as keyof MarcasAsistente)}</dd>
              {lapiz(campo)}
            </div>
          ))}
          {entidadNacional && <div><dt className="text-muted-foreground">Entidad nacional</dt><dd>{entidadNacional}</dd></div>}
          {documentos > 0 && <div className="flex gap-3"><dt className="text-muted-foreground">Documentos</dt><dd>{documentos}</dd></div>}
        </dl>
        {editar && datos.descripcion && (
          <div className="space-y-2 border-t pt-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Problema y alcance</h3>
              {lapiz("descripcion")}
            </div>
            <p key={datos.descripcion} className="leading-relaxed whitespace-pre-line text-slate-600 motion-safe:animate-in motion-safe:fade-in dark:text-slate-300">
              {!expandida && datos.descripcion.length > 360 ? datos.descripcion.slice(0, 360) + "…" : datos.descripcion}
            </p>
            {fuente("descripcion")}
            {datos.descripcion.length > 360 && (
              <button type="button" aria-expanded={expandida} onClick={() => setExpandida(!expandida)} className="text-xs font-medium underline">
                {expandida ? "Ver menos" : "Leer más"}
              </button>
            )}
          </div>
        )}
      </div>
      {editar && (
        <footer className="space-y-3 border-t p-4">
          {lista && <p className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={16} /> Datos mínimos completos
          </p>}
          <Button type="button" disabled={ocupado} onClick={onEditarDatos} className="h-10 w-full rounded-xl">
            Revisar ficha <ArrowRight size={16} />
          </Button>
        </footer>
      )}
    </section>
  );
}
