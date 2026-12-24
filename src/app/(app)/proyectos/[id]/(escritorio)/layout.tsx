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
import { PanelHugoProyecto } from "@/features/chat/components/panel-hugo-proyecto";
import { listarConversaciones } from "@/features/chat/data/listar-conversaciones";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";
import { evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import { aprobarIdea } from "@/features/formatos/actions";
import { AvisoFormatosFallidos } from "@/features/formatos/components/aviso-formatos-fallidos";
import { EstadoFormatosHugo } from "@/features/formatos/components/estado-formatos-hugo";
import { LlenarFormatos } from "@/features/formatos/components/llenar-formatos";
import { listarFormatosPagina, obtenerFormulacionPagina } from "@/features/escritorio/server/consultas-pagina";
import { formatosArrancando, formatosEnProceso } from "@/features/formatos/domain/estados";
import { AgenteIdeacion } from "@/features/ideacion/components/agente-ideacion";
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
import { FuentesExpedienteProvider } from "@/features/proyectos/components/expediente/fuentes-expediente";
import { copiandoPorPrimeraVez } from "@/features/expediente/domain/drive";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { etapaDe } from "@/features/proyectos/domain/etapas";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { requireUser } from "@/lib/auth";

/**
 * Marco del proyecto: los hilos con Hugo a la izquierda y el escritorio, con
 * sus carpetas, a la derecha. Qué hilos se ven depende del estado del proyecto
 * y no de la carpeta abierta.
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
    listarFormatosPagina(id),
    obtenerFormulacionPagina(id),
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
    enIdeacion && ideacion?.estado === "aprobada" ? (
      formatosEnCurso ? (
        <EstadoFormatosHugo href={rutaFormatos} terminados={formatosTerminados} total={formatos.length} />
      ) : formatos.length === 0 ? (
        <LlenarFormatos proyectoId={proyecto.id} />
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
  const hilosIdea = (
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
      seguirEn={enIdeacion ? undefined : actual.titulo}
      expediente={{
        total: propios.length,
        pendientes: propios.filter((d) => !d.estadoTexto).length,
        copiando: copiandoPorPrimeraVez(proyecto.carpetaDrive),
      }}
    />
  );

  // Solo lo que el visor necesita para abrir lo que citan las respuestas de Hugo.
  const fuentes = proyecto.documentos.map((d) => ({
    id: d.id, nombre: d.nombre, mimeType: d.mimeType, tamanoBytes: d.tamanoBytes, numero: d.numero,
    origen: d.origen, esReferencia: d.referencia !== null, deHugo: d.deHugo,
  }));

  return (
    <EspacioProyectoProvider>
      <MarcoEscritorio
        hugo={
          <FuentesExpedienteProvider proyectoId={proyecto.id} documentos={fuentes}>
            <PanelHugoProyecto
              key={proyecto.id}
              proyectoId={proyecto.id}
              etapa={actual.id}
              tieneConsultas={consultas.length > 0}
              hilosIdea={!enIdeacion && hilos.length > 0 ? hilosIdea : undefined}
            >
              {actual.id === "ideacion" ? (
                hilosIdea
              ) : (
                <AgenteFase
                  key={actual.id}
                  proyectoId={proyecto.id}
                  fase={actual.id}
                  hilos={hilosProyecto}
                  mensajes={mensajesProyecto}
                  usuarioId={usuario.id}
                  deLaEtapa={enEstructuracion || enFormulacion}
                  cerrado={cerrado}
                  modelos={modelos}
                  etapa={actual.id === "estructuracion" ? etapaEstructuracion : etapaFormulacion}
                />
              )}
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
