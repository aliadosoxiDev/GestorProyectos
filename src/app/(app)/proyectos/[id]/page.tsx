import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AutoRefresco } from "@/components/auto-refresco";
import { EstadoBadge } from "@/components/estado-badge";
import { ChatProyecto } from "@/features/chat/components/chat-proyecto";
import { obtenerConversacionReciente } from "@/features/chat/data/obtener-conversacion-reciente";
import { modelosChat } from "@/features/chat/server/modelos-chat";
import { BotonEvaluar } from "@/features/evaluaciones/components/acciones-evaluacion";
import { PanelEvaluacion } from "@/features/evaluaciones/components/panel-evaluacion";
import { evaluacionEnProceso } from "@/features/evaluaciones/estados";
import { AccionesProyecto } from "@/features/proyectos/components/acciones-proyecto";
import { IconoDocumento } from "@/features/proyectos/components/icono-documento";
import { tituloDe } from "@/features/proyectos/estados";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { TIPOS_INTERVENCION } from "@/features/proyectos/tipos-intervencion";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { QuitarDocumento } from "@/features/proyectos/components/quitar-documento";
import { SelectorColor } from "@/features/proyectos/components/selector-color";
import { colorDe } from "@/features/proyectos/colores";
import { SubirDocumentos } from "@/features/proyectos/components/subir-documentos";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { requireUser } from "@/lib/auth";
import { formatoTamano } from "@/lib/formato";

async function DetalleProyecto({ params }: { params: PageProps<"/proyectos/[id]">["params"] }) {
  const usuario = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, conversacion, modelos] = await Promise.all([
    obtenerProyecto(id),
    obtenerConversacionReciente(id, usuario.id),
    modelosChat(),
  ]);
  if (!proyecto) notFound();

  const evaluacion = proyecto.evaluaciones[0];
  const procesando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));

  // En pantallas anchas oxIA ocupa un panel a la derecha con todo el alto y el
  // detalle se desplaza por su cuenta. En pantallas angostas va debajo.
  return (
    <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
      <div className="min-w-0 flex-1 lg:overflow-y-auto lg:px-6 lg:py-8">
        <div className="mx-auto w-full max-w-5xl space-y-8">
          <AutoRefresco activo={procesando} />
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-x-3">
                <SelectorColor proyectoId={proyecto.id} color={colorDe(proyecto)} />
                <h1 className="text-2xl font-semibold">{proyecto.nombre}</h1>
              </div>
              <p className="flex flex-wrap gap-x-3 text-slate-500">
                <span>{proyecto.entidad}</span>
                {proyecto.municipio && <span>{proyecto.municipio}</span>}
                {proyecto.departamento && <span>{proyecto.departamento}</span>}
                {proyecto.lineaInversion && <span>{NOMBRES_LINEA_INVERSION[proyecto.lineaInversion]}</span>}
                {proyecto.tipoIntervencion && <span>{TIPOS_INTERVENCION[proyecto.tipoIntervencion].nombre}</span>}
                {proyecto.bpin && <span>BPIN {proyecto.bpin}</span>}
                <span>{MODALIDADES_PROYECTO[proyecto.modalidad].nombre}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-x-2">
              <EstadoBadge estado={proyecto.estado} etiqueta={tituloDe(proyecto.estado)} />
              <AccionesProyecto proyectoId={proyecto.id} nombre={proyecto.nombre} color={colorDe(proyecto)} />
            </div>
          </div>

          <section id="expediente" className="scroll-mt-6 space-y-3">
            <h2 className="text-lg font-semibold">Expediente ({proyecto.documentos.length})</h2>
            <SubirDocumentos proyectoId={proyecto.id} />
            {proyecto.documentos.length > 0 && (
              <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-sm">
                {proyecto.documentos.map((d) => (
                  <li key={d.id} className="flex items-center gap-x-3 py-1.5 pr-2 pl-4">
                    <IconoDocumento nombre={d.nombre} />
                    <span className="min-w-0 flex-1 truncate">{d.nombre}</span>
                    <span className="shrink-0 text-slate-500">{formatoTamano(d.tamanoBytes)}</span>
                    <QuitarDocumento documentoId={d.id} nombre={d.nombre} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">Evaluación de completitud</h2>
              <BotonEvaluar proyectoId={proyecto.id} deshabilitado={procesando || proyecto.documentos.length === 0} />
            </div>
            <PanelEvaluacion evaluacion={evaluacion} tieneDocumentos={proyecto.documentos.length > 0} />
          </section>
        </div>
      </div>
      <aside className="h-[36rem] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white lg:h-auto lg:w-[26rem] lg:rounded-none lg:border-y-0 lg:border-r-0 xl:w-[30rem]">
        <ChatProyecto
          proyectoId={proyecto.id}
          inicial={conversacion ?? { id: crypto.randomUUID(), mensajes: [] }}
          tieneDocumentos={proyecto.documentos.length > 0}
          modelos={modelos}
        />
      </aside>
    </div>
  );
}

export default function ProyectoPage(props: PageProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<p className="text-slate-500">Cargando proyecto…</p>}>
      <DetalleProyecto params={props.params} />
    </Suspense>
  );
}
