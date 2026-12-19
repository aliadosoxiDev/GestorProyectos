import { CargaProyecto } from "@/features/proyectos/components/carga-proyecto";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AgenteFase } from "@/features/agentes/components/agente-fase";
import { listarMensajesFase } from "@/features/agentes/data/listar-mensajes-fase";
import { cambiosVigentes } from "@/features/agentes/domain/edicion";
import { motivoProyectoCerrado } from "@/features/agentes/domain/fases";
import { resumenEstructuracion, resumenFormulacion } from "@/features/agentes/etapa";
import { PanelLateralHugo } from "@/features/chat/components/panel-lateral-hugo";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";
import { estadoAgenteEstructuracion } from "@/features/evaluaciones/domain/estados";
import { evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import { aprobarIdea } from "@/features/formatos/actions";
import { EstadoFormatosHugo } from "@/features/formatos/components/estado-formatos-hugo";
import { LlenarFormatos } from "@/features/formatos/components/llenar-formatos";
import { listarFormatos } from "@/features/formatos/data/listar-formatos";
import { formatosArrancando, formatosEnProceso } from "@/features/formatos/domain/estados";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { estadoAgenteFormulacion } from "@/features/formulacion/domain/estados";
import { AgenteIdeacion } from "@/features/ideacion/components/agente-ideacion";
import { listarHilos } from "@/features/conversaciones/data/listar-hilos";
import { listarIdeaciones } from "@/features/ideacion/data/listar-ideaciones";
import { listarMensajesHilos } from "@/features/ideacion/data/listar-mensajes-hilos";
import { estadoAgenteIdeacion } from "@/features/ideacion/domain/estados";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { cifrasEstimadas } from "@/features/presupuesto/domain/estimados";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { BarraEtapas } from "@/features/proyectos/components/barra-etapas";
import { EspacioProyectoProvider } from "@/features/proyectos/components/espacio-proyecto";
import { FichaProyecto } from "@/features/proyectos/components/ficha-proyecto";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { requireUser } from "@/lib/auth";

/**
 * Marco común a las etapas del proyecto: el artefacto vivo a la izquierda y un
 * único panel de Hugo a la derecha adaptado a la etapa visible.
 */
async function MarcoProyecto({ params, children }: { params: LayoutProps<"/proyectos/[id]">["params"]; children: React.ReactNode }) {
  const usuario = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [
    proyecto,
    modelos,
    ideaciones,
    hilos,
    mensajes,
    formatos,
    formulacion,
    presupuesto,
    hilosEstructuracion,
    mensajesEstructuracion,
    hilosFormulacion,
    mensajesFormulacion,
  ] = await Promise.all([
    obtenerProyectoPagina(id),
    modelosElegibles(),
    listarIdeaciones(id),
    listarHilos(id, "ideacion"),
    listarMensajesHilos(id),
    listarFormatos(id),
    obtenerUltimaFormulacion(id),
    obtenerPresupuesto(id),
    listarHilos(id, "estructuracion"),
    listarMensajesFase(id, "estructuracion"),
    listarHilos(id, "formulacion"),
    listarMensajesFase(id, "formulacion"),
  ]);
  if (!proyecto) notFound();
  const ideacion = ideaciones.at(-1);

  const tieneDocumentos = proyecto.documentos.length > 0;
  const evaluacion = proyecto.evaluaciones[0];
  const desactualizada = evaluacionDesactualizada({ documentos: proyecto.documentos, evaluacion });
  const aprobada = ideaciones.findLast((i) => i.estado === "aprobada");
  const formatosEnCurso = formatosEnProceso(formatos) || formatosArrancando(aprobada, formatos);
  const formatosTerminados = formatos.filter((f) => f.estado === "listo" || f.estado === "fallido").length;

  const enIdeacion = proyecto.estado === "ideacion";
  const enEstructuracion = proyecto.estado === "expediente" || proyecto.estado === "en_evaluacion" || proyecto.estado === "en_revision";
  const enFormulacion = proyecto.estado === "en_formulacion";
  const cerrado = motivoProyectoCerrado(proyecto.estado) !== null;
  // Hugo cambia lo mismo desde los hilos de las dos etapas.
  const mensajesProyecto = [...mensajesEstructuracion, ...mensajesFormulacion];

  const baseIdeacion = estadoAgenteIdeacion(ideacion, enIdeacion);
  const metaIdeacion = {
    titulo: "Agente ideador",
    ...(formatosEnCurso && !baseIdeacion.enProceso && !baseIdeacion.requiereAccion
      ? { estado: "Llenando formatos", tono: "trabajando" as const, requiereAccion: false, enProceso: true }
      : baseIdeacion),
  };
  const metaEstructuracion = {
    titulo: "Agente evaluador",
    ...estadoAgenteEstructuracion(evaluacion, tieneDocumentos, desactualizada, enEstructuracion),
  };
  const metaFormulacion = { titulo: "Agente formulador", ...estadoAgenteFormulacion(formulacion, enFormulacion) };
  const etapaEstructuracion = resumenEstructuracion({
    evaluacion,
    presupuesto: conEstadoVigente(presupuesto, new Date())?.estado ?? null,
    tieneDocumentos,
    desactualizada,
    editable: enEstructuracion,
    corregidos: evaluacion ? cambiosVigentes(mensajesProyecto, { evaluacionId: evaluacion.id }).length : 0,
    estimadas: presupuesto?.presupuesto ? cifrasEstimadas(presupuesto.presupuesto).length : 0,
  });
  const etapaFormulacion = resumenFormulacion({
    formulacion,
    editable: enFormulacion,
    cambiados: formulacion ? cambiosVigentes(mensajesProyecto, { formulacionId: formulacion.id }).length : 0,
  });

  const modoInicial =
    (enIdeacion && (metaIdeacion.requiereAccion || metaIdeacion.enProceso || formatosEnCurso)) ||
    (enEstructuracion && (metaEstructuracion.requiereAccion || metaEstructuracion.enProceso)) ||
    (enFormulacion && (metaFormulacion.requiereAccion || metaFormulacion.enProceso))
      ? "agente"
      : "chat";

  const accionFormatos =
    enIdeacion && ideacion?.estado === "aprobada" ? (
      formatosEnCurso ? (
        <EstadoFormatosHugo terminados={formatosTerminados} total={formatos.length} />
      ) : (
        <LlenarFormatos proyectoId={proyecto.id} primeraVez={formatos.length === 0} />
      )
    ) : undefined;

  return (
    <EspacioProyectoProvider modoInicial={modoInicial}>
      <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
        <div className="scroll-sutil min-w-0 flex-1 lg:overflow-y-auto">
          <FichaProyecto proyecto={proyecto} pie={<BarraEtapas proyectoId={proyecto.id} estado={proyecto.estado} />} />
          <div className="mx-auto w-full max-w-5xl pt-6 lg:px-6 lg:pb-10">{children}</div>
        </div>
        <PanelLateralHugo
          key={proyecto.id}
          proyectoId={proyecto.id}
          inicial={{ id: crypto.randomUUID(), mensajes: [] }}
          tieneDocumentos={tieneDocumentos}
          modelos={modelos}
          metaIdeacion={metaIdeacion}
          metaEstructuracion={metaEstructuracion}
          metaFormulacion={metaFormulacion}
          slotIdeacion={
            <AgenteIdeacion
              proyectoId={proyecto.id}
              ideaciones={ideaciones}
              hilos={hilos}
              mensajes={mensajes}
              usuarioId={usuario.id}
              editable={enIdeacion}
              accionFormatos={accionFormatos}
              onAprobar={aprobarIdea}
              modelos={modelos}
            />
          }
          slotEstructuracion={
            <AgenteFase
              proyectoId={proyecto.id}
              fase="estructuracion"
              hilos={hilosEstructuracion}
              mensajes={mensajesEstructuracion}
              usuarioId={usuario.id}
              deLaEtapa={enEstructuracion}
              cerrado={cerrado}
              modelos={modelos}
              etapa={etapaEstructuracion}
            />
          }
          slotFormulacion={
            <AgenteFase
              proyectoId={proyecto.id}
              fase="formulacion"
              hilos={hilosFormulacion}
              mensajes={mensajesFormulacion}
              usuarioId={usuario.id}
              deLaEtapa={enFormulacion}
              cerrado={cerrado}
              modelos={modelos}
              etapa={etapaFormulacion}
            />
          }
        />
      </div>
    </EspacioProyectoProvider>
  );
}

export default function EtapasLayout({ params, children }: LayoutProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<CargaProyecto />}>
      <MarcoProyecto params={params}>{children}</MarcoProyecto>
    </Suspense>
  );
}
