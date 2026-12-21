import { CargaProyecto } from "@/features/proyectos/components/carga-proyecto";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AgenteFase } from "@/features/agentes/components/agente-fase";
import { listarMensajesProyecto } from "@/features/agentes/data/listar-mensajes-proyecto";
import { cambiosVigentes } from "@/features/agentes/domain/edicion";
import { FASES_AGENTE, motivoProyectoCerrado } from "@/features/agentes/domain/fases";
import { resumenEstructuracion, resumenFormulacion } from "@/features/agentes/etapa";
import { resultadosEnEtapa } from "@/features/evaluaciones/domain/exigencia";
import { PanelLateralHugo } from "@/features/chat/components/panel-lateral-hugo";
import { listarConversaciones } from "@/features/chat/data/listar-conversaciones";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";
import { evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import { aprobarIdea } from "@/features/formatos/actions";
import { AvisoFormatosFallidos } from "@/features/formatos/components/aviso-formatos-fallidos";
import { EstadoFormatosHugo } from "@/features/formatos/components/estado-formatos-hugo";
import { LlenarFormatos } from "@/features/formatos/components/llenar-formatos";
import { listarFormatos } from "@/features/formatos/data/listar-formatos";
import { formatosArrancando, formatosEnProceso } from "@/features/formatos/domain/estados";
import { obtenerUltimaFormulacion } from "@/features/formulacion/data/obtener-ultima-formulacion";
import { AgenteIdeacion } from "@/features/ideacion/components/agente-ideacion";
import { listarHilos } from "@/features/conversaciones/data/listar-hilos";
import { listarIdeaciones } from "@/features/ideacion/data/listar-ideaciones";
import { listarMensajesHilos } from "@/features/ideacion/data/listar-mensajes-hilos";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { cifrasEstimadas } from "@/features/presupuesto/domain/estimados";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { BarraEtapas } from "@/features/proyectos/components/barra-etapas";
import { EspacioProyectoProvider } from "@/features/proyectos/components/espacio-proyecto";
import { FichaProyecto } from "@/features/proyectos/components/ficha-proyecto";
import { etapaDe, rutaEtapa } from "@/features/proyectos/domain/etapas";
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
    hilosProyecto,
    mensajesProyecto,
    consultas,
  ] = await Promise.all([
    obtenerProyectoPagina(id),
    modelosElegibles(),
    listarIdeaciones(id),
    listarHilos(id, "ideacion"),
    listarMensajesHilos(id),
    listarFormatos(id),
    obtenerUltimaFormulacion(id),
    obtenerPresupuesto(id),
    // Estructuración y Formulación comparten los hilos: un solo Hugo con todas sus herramientas.
    listarHilos(id, FASES_AGENTE),
    listarMensajesProyecto(id),
    // Las consultas de cuando había chat de Consultas: privadas y de solo lectura.
    listarConversaciones(id, usuario.id),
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
  // Pasada la ideación, Hugo sigue en los hilos del proyecto.
  const actual = etapaDe(proyecto.estado);
  const seguirEn = enIdeacion ? undefined : { etapa: actual.titulo, href: rutaEtapa(proyecto.id, actual.id) };

  const etapaEstructuracion = resumenEstructuracion({
    // Lo que falta de un requisito que todavía no se exige no cuenta en contra.
    evaluacion: evaluacion && { ...evaluacion, resultados: resultadosEnEtapa(evaluacion.resultados, { estado: proyecto.estado, origen: proyecto.origen }) },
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

  const formatosCompletados = formatos.length > 0 && formatos.every((f) => f.estado === "listo");

  const accionFormatos =
    enIdeacion && ideacion?.estado === "aprobada" ? (
      formatosEnCurso ? (
        <EstadoFormatosHugo terminados={formatosTerminados} total={formatos.length} />
      ) : formatos.length === 0 ? (
        <LlenarFormatos proyectoId={proyecto.id} />
      ) : !formatosCompletados ? (
        // Solo avisa y lleva al paso de formatos: relanzar todo desde aquí rehacía también los que ya estaban listos.
        <AvisoFormatosFallidos
          fallidos={formatos.filter((f) => f.estado !== "listo").length}
          href={`${rutaEtapa(proyecto.id, "ideacion")}#formatos`}
        />
      ) : undefined
    ) : undefined;

  return (
    <EspacioProyectoProvider>
      <div className="flex flex-col gap-8 lg:-mx-6 lg:-my-8 lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0">
        <div className="scroll-sutil min-w-0 flex-1 lg:overflow-y-auto">
          <FichaProyecto proyecto={proyecto} pie={<BarraEtapas proyectoId={proyecto.id} estado={proyecto.estado} />} />
          <div className="mx-auto w-full max-w-5xl pt-6 lg:px-6 lg:pb-10">{children}</div>
        </div>
        <PanelLateralHugo
          key={proyecto.id}
          proyectoId={proyecto.id}
          tieneConsultas={consultas.length > 0}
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
              seguirEn={seguirEn}
            />
          }
          slotEstructuracion={
            <AgenteFase
              proyectoId={proyecto.id}
              fase="estructuracion"
              hilos={hilosProyecto}
              mensajes={mensajesProyecto}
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
              hilos={hilosProyecto}
              mensajes={mensajesProyecto}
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
