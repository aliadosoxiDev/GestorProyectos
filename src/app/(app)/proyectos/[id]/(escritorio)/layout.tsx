import { CargaProyecto } from "@/features/proyectos/components/carga-proyecto";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { AgenteFase } from "@/features/agentes/components/agente-fase";
import { listarAdjuntosProyecto } from "@/features/agentes/data/listar-adjuntos-proyecto";
import { listarMensajesProyecto } from "@/features/agentes/data/listar-mensajes-proyecto";
import { cambiosVigentes } from "@/features/agentes/domain/edicion";
import { motivoProyectoCerrado } from "@/features/agentes/domain/fases";
import { resumenEstructuracion, resumenFormulacion, resumenIdeacion } from "@/features/agentes/etapa";
import { resultadosEnEtapa } from "@/features/evaluaciones/domain/exigencia";
import { PanelHugoProyecto } from "@/features/chat/components/panel-hugo-proyecto";
import { listarConversaciones } from "@/features/chat/data/listar-conversaciones";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";
import { evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import { AvisoFormatosFallidos } from "@/features/formatos/components/aviso-formatos-fallidos";
import { EstadoFormatosHugo } from "@/features/formatos/components/estado-formatos-hugo";
import { LlenarFormatos } from "@/features/formatos/components/llenar-formatos";
import { obtenerFormatosPagina, obtenerFormulacionPagina } from "@/features/escritorio/server/consultas-pagina";
import { formatosEnProceso } from "@/features/formatos/domain/estados";
import { listarHilos } from "@/features/conversaciones/data/listar-hilos";
import { listarIdeaciones } from "@/features/ideacion/data/listar-ideaciones";
import { listarMensajesHilos } from "@/features/ideacion/data/listar-mensajes-hilos";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { cifrasEstimadas } from "@/features/presupuesto/domain/estimados";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { AvanceEtapas } from "@/features/proyectos/components/avance-etapas";
import { MarcoEscritorio } from "@/features/proyectos/components/marco-escritorio";
import { EspacioProyectoProvider } from "@/features/proyectos/components/espacio-proyecto";
import { FichaProyecto } from "@/features/proyectos/components/ficha-proyecto";
import { FuentesExpedienteProvider } from "@/features/expediente/components/fuentes-expediente";
import { RevisarDriveAlAbrir } from "@/features/expediente/components/revisar-drive-al-abrir";
import { copiandoPorPrimeraVez } from "@/features/expediente/domain/drive";
import { pickerDriveDisponible } from "@/features/expediente/server/google-drive-oauth";
import { RefrescarSiCambia } from "@/features/proyectos/components/refrescar-si-cambia";
import { obtenerMarcaCambios } from "@/features/proyectos/data/obtener-marca-cambios";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { etapaDe } from "@/features/proyectos/domain/etapas";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { requireUser } from "@/lib/auth";

/**
 * Marco del proyecto: los hilos con Hugo a la izquierda y el escritorio, con
 * sus carpetas, a la derecha. Qué puede hacer Hugo depende del estado del proyecto
 * y no de la carpeta abierta.
 */
async function MarcoProyecto({ params, children }: { params: LayoutProps<"/proyectos/[id]">["params"]; children: React.ReactNode }) {
  const usuario = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [
    marca,
    proyecto,
    modelos,
    ideaciones,
    hilos,
    mensajes,
    formulacion,
    presupuesto,
    mensajesProyecto,
    adjuntosEnviados,
    consultas,
  ] = await Promise.all([
    obtenerMarcaCambios(id),
    obtenerProyectoPagina(id),
    modelosElegibles(),
    listarIdeaciones(id),
    listarHilos(id),
    listarMensajesHilos(id),
    obtenerFormulacionPagina(id),
    obtenerPresupuesto(id),
    listarMensajesProyecto(id),
    listarAdjuntosProyecto(id),
    // Las consultas de cuando había chat de Consultas: privadas y de solo lectura.
    listarConversaciones(id, usuario.id),
  ]);
  if (!proyecto) notFound();
  const ideacion = ideaciones.at(-1);

  const tieneDocumentos = proyecto.documentos.length > 0;
  const evaluacion = proyecto.evaluaciones[0];
  const desactualizada = evaluacionDesactualizada({ documentos: proyecto.documentos, evaluacion });
  // Solo Ideación muestra en el hilo cómo van los formatos.
  const vistaFormatos = proyecto.estado === "ideacion" && ideacion?.estado === "aprobada" ? await obtenerFormatosPagina(proyecto) : null;
  const formatos = vistaFormatos?.formatos ?? [];
  const formatosEnCurso = formatosEnProceso(formatos) || Boolean(vistaFormatos?.arrancando);
  const formatosTerminados = formatos.filter((f) => f.estado === "listo" || f.estado === "fallido").length;

  const enIdeacion = proyecto.estado === "ideacion";
  const enEstructuracion = proyecto.estado === "expediente" || proyecto.estado === "en_evaluacion" || proyecto.estado === "en_revision";
  const enFormulacion = proyecto.estado === "en_formulacion";
  const cerrado = motivoProyectoCerrado(proyecto.estado) !== null;
  // El chat es el mismo en todas las etapas.
  const actual = etapaDe(proyecto.estado);
  const rutaFormatos = rutaEscritorio(proyecto.id, "idea", "formatos");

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
    vistaFormatos ? (
      formatosEnCurso ? (
        <EstadoFormatosHugo href={rutaFormatos} terminados={formatosTerminados} total={formatos.length} />
      ) : formatos.length === 0 ? (
        vistaFormatos.porLlenar && <LlenarFormatos proyectoId={proyecto.id} />
      ) : !formatosCompletados ? (
        // Solo avisa y lleva a los formatos: relanzar todo desde aquí rehacía también los que ya estaban listos.
        <AvisoFormatosFallidos
          fallidos={formatos.filter((f) => f.estado !== "listo").length}
          href={rutaFormatos}
        />
      ) : undefined
    ) : undefined;

  // Las copias de la biblioteca no cuentan: el ideador no espera su texto.
  const propios = proyecto.documentos.filter((d) => d.referencia === null);
  // Solo lo que el visor necesita para abrir lo que citan las respuestas de Hugo.
  const fuentes = proyecto.documentos.map((d) => ({
    id: d.id, nombre: d.nombre, mimeType: d.mimeType, tamanoBytes: d.tamanoBytes, numero: d.numero,
    origen: d.origen, esReferencia: d.referencia !== null, deHugo: d.deHugo,
  }));

  return (
    <EspacioProyectoProvider>
      <RefrescarSiCambia proyectoId={proyecto.id} marca={marca} />
      {proyecto.carpetaDrive && (
        <RevisarDriveAlAbrir key={proyecto.id} proyectoId={proyecto.id} actualizadaEn={proyecto.carpetaDrive.updatedAt.toISOString()} />
      )}
      <MarcoEscritorio
        hugo={
          <FuentesExpedienteProvider proyectoId={proyecto.id} documentos={fuentes}>
            <PanelHugoProyecto
              key={proyecto.id}
              proyectoId={proyecto.id}
              tieneConsultas={consultas.length > 0}
            >
              <AgenteFase
                proyectoId={proyecto.id}
                fase={actual.id}
                hilos={hilos}
                mensajes={mensajesProyecto}
                adjuntosEnviados={adjuntosEnviados}
                conDrive={pickerDriveDisponible()}
                ideaciones={ideaciones}
                mensajesIdea={mensajes}
                usuarioId={usuario.id}
                deLaEtapa={enIdeacion || enEstructuracion || enFormulacion}
                cerrado={cerrado}
                modelos={modelos}
                etapa={{ ideacion: resumenIdeacion(ideacion), estructuracion: etapaEstructuracion, formulacion: etapaFormulacion }[actual.id]}
                expediente={{
                  total: propios.length,
                  pendientes: propios.filter((d) => !d.estadoTexto).length,
                  copiando: copiandoPorPrimeraVez(proyecto.carpetaDrive),
                }}
                accionFormatos={accionFormatos}
              />
            </PanelHugoProyecto>
          </FuentesExpedienteProvider>
        }
      >
        <FichaProyecto proyecto={proyecto} pie={<AvanceEtapas proyectoId={proyecto.id} estado={proyecto.estado} />} />
        <div className="mx-auto w-full max-w-5xl px-6 pt-6 pb-10">{children}</div>
      </MarcoEscritorio>
    </EspacioProyectoProvider>
  );
}

export default function EscritorioLayout({ params, children }: LayoutProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<CargaProyecto />}>
      <MarcoProyecto params={params}>{children}</MarcoProyecto>
    </Suspense>
  );
}
