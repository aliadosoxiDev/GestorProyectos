import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AlertTriangle, Blocks, Briefcase, Building2, CalendarCheck, FileBadge, Hammer, Handshake, Hash, Layers, MapPin, Milestone } from "lucide-react";
import { z } from "zod";
import { AutoRefresco } from "@/components/auto-refresco";
import { EstadoBadge } from "@/components/estado-badge";
import { ChatOxia } from "@/features/chat/components/chat-oxia";
import { modelosChat } from "@/features/chat/server/modelos-chat";
import { BotonEvaluar } from "@/features/evaluaciones/components/acciones-evaluacion";
import { PanelEvaluacion, PanelRevision } from "@/features/evaluaciones/components/panel-evaluacion";
import { SeccionPaso } from "@/features/evaluaciones/components/ruta-pasos";
import { evaluacionEnProceso } from "@/features/evaluaciones/estados";
import { evaluacionDesactualizada, pasosDelProyecto } from "@/features/evaluaciones/pasos";
import { AccionesProyecto } from "@/features/proyectos/components/acciones-proyecto";
import { EditarDatosRegistro } from "@/features/proyectos/components/editar-datos-registro";
import { PlazoRevision } from "@/features/proyectos/components/plazo-revision";
import { textoMunicipios } from "@/features/proyectos/divipola";
import { nombreTentativo } from "@/features/proyectos/identidad";
import { ListaExpediente } from "@/features/proyectos/components/lista-expediente";
import { tituloDe } from "@/features/proyectos/estados";
import { NOMBRES_LINEA_INVERSION } from "@/features/proyectos/lineas-inversion";
import { TIPOS_INTERVENCION } from "@/features/proyectos/tipos-intervencion";
import { FASES_PROYECTO } from "@/features/proyectos/fases";
import { MODALIDADES_PROYECTO } from "@/features/proyectos/modalidades";
import { OPCIONES_VINCULACION } from "@/features/proyectos/opciones-vinculacion";
import { SelectorColor } from "@/features/proyectos/components/selector-color";
import { SelectorTipologia } from "@/features/proyectos/components/selector-tipologia";
import { tipologiasDe } from "@/features/proyectos/tipologias";
import { colorDe } from "@/features/proyectos/colores";
import { SubirDocumentos } from "@/features/proyectos/components/subir-documentos";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { documentoDeReferencia } from "@/features/referencia/server/referencia";
import { requireUser } from "@/lib/auth";
import { FoldText } from "@/components/ui/fold-text";
import { formatoFechaCorta } from "@/lib/formato";

async function DetalleProyecto({ params }: { params: PageProps<"/proyectos/[id]">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, modelos] = await Promise.all([obtenerProyecto(id), modelosChat()]);
  if (!proyecto) notFound();

  const evaluacion = proyecto.evaluaciones[0];
  const procesando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));
  const hayDocumentos = proyecto.documentos.length > 0;
  const [pasoExpediente, pasoEvaluacion, pasoRevision] = pasosDelProyecto({ documentos: proyecto.documentos, evaluacion });
  const desactualizada = evaluacionDesactualizada({ documentos: proyecto.documentos, evaluacion });
  // Con un resultado vigente, volver a evaluar pasa a segundo plano.
  const resultadoVigente = Boolean(evaluacion) && !procesando && evaluacion?.estado !== "fallida" && !desactualizada;

  const ubicacion = [textoMunicipios(proyecto.departamento, proyecto.municipios), proyecto.departamento].filter(Boolean).join(", ");
  // Con varios municipios el texto los cuenta: el detalle los nombra al pasar el cursor.
  const detalleUbicacion = proyecto.municipios.length > 1 ? `Municipios: ${proyecto.municipios.join(", ")}` : "Ubicación";
  const radicado = proyecto.estado === "radicado" && proyecto.radicadoEn ? proyecto.radicadoEn : null;
  const datos: { icono: ReactNode; etiqueta: string; valor: ReactNode; detalle?: string }[] = [
    { icono: <Building2 size={13} />, etiqueta: "Entidad territorial beneficiaria", valor: proyecto.entidad },
    ...(proyecto.contribuyente ? [{ icono: <Briefcase size={13} />, etiqueta: "Contribuyente", valor: proyecto.contribuyente }] : []),
    ...(ubicacion ? [{ icono: <MapPin size={13} />, etiqueta: "Ubicación", valor: ubicacion, detalle: detalleUbicacion }] : []),
    { icono: <FileBadge size={13} />, etiqueta: "Modalidad", valor: MODALIDADES_PROYECTO[proyecto.modalidad].nombre },
    { icono: <Handshake size={13} />, etiqueta: "Opción de vinculación", valor: OPCIONES_VINCULACION[proyecto.opcion].nombre },
    { icono: <Milestone size={13} />, etiqueta: "Fase", valor: FASES_PROYECTO[proyecto.fase].nombre },
    ...(proyecto.lineaInversion
      ? [{ icono: <Layers size={13} />, etiqueta: "Línea de inversión", valor: NOMBRES_LINEA_INVERSION[proyecto.lineaInversion] }]
      : []),
    ...(proyecto.tipoIntervencion
      ? [{ icono: <Hammer size={13} />, etiqueta: "Tipo de intervención", valor: TIPOS_INTERVENCION[proyecto.tipoIntervencion].nombre }]
      : []),
    ...(proyecto.lineaInversion && tipologiasDe(proyecto.lineaInversion).length > 0
      ? [
          {
            icono: <Blocks size={13} />,
            etiqueta: "Tipología del Anexo 1",
            valor: <SelectorTipologia proyectoId={proyecto.id} linea={proyecto.lineaInversion} tipologia={proyecto.tipologia} />,
          },
        ]
      : []),
    ...(proyecto.bpin ? [{ icono: <Hash size={13} />, etiqueta: "BPIN", valor: proyecto.bpin }] : []),
    ...(proyecto.radicadoEn
      ? [{ icono: <CalendarCheck size={13} />, etiqueta: "Radicado", valor: `Radicado el ${formatoFechaCorta(proyecto.radicadoEn)}` }]
      : []),
  ];

  // En pantallas anchas Hugo ocupa un panel a la derecha con todo el alto y el
  // detalle se desplaza por su cuenta. En pantallas angostas va debajo.
  return (
    <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
      <div className="scroll-sutil min-w-0 flex-1 lg:overflow-y-auto">
        <AutoRefresco activo={procesando} />
        {/* Banner de borde a borde: qué es el proyecto. En qué paso va lo cuenta la ruta vertical de abajo. */}
        <header className="-mx-6 -mt-8 border-b border-slate-200 bg-white lg:m-0 dark:border-white/10 dark:bg-[#101622]">
          <div className="mx-auto w-full max-w-5xl px-6 pt-6 pb-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-3">
                <div className="flex items-center gap-x-3">
                  <SelectorColor proyectoId={proyecto.id} color={colorDe(proyecto)} />
                  <h1 className="text-2xl font-semibold">
                    <FoldText text={proyecto.nombre} splitBy="word" stagger={0.08} hoverRefold refoldRadius={60} />
                  </h1>
                </div>
                {nombreTentativo(proyecto) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nombre tentativo. La MGA asigna el definitivo y el BPIN al registrar el proyecto.
                  </p>
                )}
                <dl className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                  {datos.map((d) => (
                    <div key={d.etiqueta} title={d.detalle ?? d.etiqueta} className="inline-flex max-w-full items-center gap-x-1.5">
                      <dt className="shrink-0 text-slate-400 dark:text-slate-500">
                        {d.icono}
                        <span className="sr-only">{d.etiqueta}</span>
                      </dt>
                      <dd className="truncate">{d.valor}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="flex shrink-0 items-center gap-x-2">
                <EditarDatosRegistro
                  proyectoId={proyecto.id}
                  nombre={proyecto.nombre}
                  bpin={proyecto.bpin}
                  contribuyente={proyecto.contribuyente}
                  radicadoEn={proyecto.radicadoEn}
                  mostrarRadicacion={proyecto.radicadoEn !== null || ["radicado", "aprobado", "rechazado"].includes(proyecto.estado)}
                />
                <EstadoBadge estado={proyecto.estado} etiqueta={tituloDe(proyecto.estado)} />
                <AccionesProyecto proyectoId={proyecto.id} nombre={proyecto.nombre} color={colorDe(proyecto)} />
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto w-full max-w-5xl pt-8 lg:px-6 lg:pb-8">
          {radicado && (
            <div className="mb-8">
              <PlazoRevision modalidad={proyecto.modalidad} fase={proyecto.fase} opcion={proyecto.opcion} radicadoEn={radicado} />
            </div>
          )}
          {/* Sin espacio entre pasos: la línea que los une debe ser continua. */}
          <div>
          <SeccionPaso
            paso={pasoExpediente}
            descripcion="Los soportes que el agente va a revisar: cartas, certificaciones, estudios y documentos técnicos."
          >
            <div className="space-y-3">
              {hayDocumentos && (
                <ListaExpediente
                  proyectoId={proyecto.id}
                  documentos={proyecto.documentos.map((d) => ({
                    id: d.id,
                    nombre: d.nombre,
                    mimeType: d.mimeType,
                    tamanoBytes: d.tamanoBytes,
                    esReferencia: Boolean(documentoDeReferencia(d.texto?.sha256)),
                  }))}
                />
              )}
              <SubirDocumentos proyectoId={proyecto.id} compacto={hayDocumentos} />
            </div>
          </SeccionPaso>

          <SeccionPaso
            paso={pasoEvaluacion}
            descripcion="El agente contrasta el expediente con el catálogo de requisitos de la modalidad."
            accion={
              !procesando && (
                <BotonEvaluar
                  proyectoId={proyecto.id}
                  deshabilitado={!hayDocumentos}
                  secundario={resultadoVigente}
                  etiqueta={evaluacion ? "Volver a evaluar" : "Evaluar completitud"}
                />
              )
            }
          >
            <div className="space-y-3">
              {desactualizada && (
                <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  Subiste documentos después de esta evaluación. Vuelve a evaluar para que el resultado los tenga en cuenta.
                </p>
              )}
              <PanelEvaluacion evaluacion={evaluacion} tieneDocumentos={hayDocumentos} />
            </div>
          </SeccionPaso>

          <SeccionPaso
            paso={pasoRevision}
            descripcion="Con el resultado a la vista, decide si el expediente pasa a formulación."
            ultimo
          >
            <PanelRevision evaluacion={evaluacion} />
          </SeccionPaso>
          </div>
        </div>
      </div>
      <aside className="h-[36rem] shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white lg:h-auto lg:w-[26rem] lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l xl:w-[30rem] dark:border-white/10 dark:bg-[#0d0e12]">
        <ChatOxia
          key={proyecto.id}
          proyectoId={proyecto.id}
          inicial={{ id: crypto.randomUUID(), mensajes: [] }}
          tieneDocumentos={hayDocumentos}
          modelos={modelos}
        />
      </aside>
    </div>
  );
}

export default function ProyectoPage(props: PageProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<p className="text-slate-500 dark:text-slate-400">Cargando proyecto…</p>}>
      <DetalleProyecto params={props.params} />
    </Suspense>
  );
}
