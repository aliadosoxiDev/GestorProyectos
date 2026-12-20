import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PasoEtapa } from "@/components/layout/paso-etapa";
import { certificadosEnSeccionPropia, datosFormatos, formatosDelProyecto } from "@/features/formatos/domain/catalogo";
import { PanelFormatos } from "@/features/formatos/components/panel-formatos";
import { listarFormatos } from "@/features/formatos/data/listar-formatos";
import { originalesSubidos } from "@/features/formatos/server/originales";
import { estadoPasoFormatos, formatosArrancando, formatosEnProceso } from "@/features/formatos/domain/estados";
import { TarjetaElegibilidad } from "@/features/elegibilidad/components/tarjeta-elegibilidad";
import { AvisoIdeacion } from "@/features/ideacion/components/aviso-ideacion";
import { PanelIdea } from "@/features/ideacion/components/panel-idea";
import { listarMensajesIdeacion } from "@/features/ideacion/data/listar-mensajes-ideacion";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { estadoPasoIdea, ideacionEnProceso, ideacionVencida } from "@/features/ideacion/domain/estados";
import { ExpedienteProyecto } from "@/features/proyectos/components/expediente/expediente-proyecto";
import { obtenerProyectoPagina } from "@/features/proyectos/server/obtener-proyecto-pagina";
import { etapaAlcanzada, rutaProyecto } from "@/features/proyectos/domain/etapas";
import { clasificacionDisponible, documentosExpediente, driveExpediente } from "@/features/proyectos/server/documentos-expediente";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Ideación" };

/** Ideación: insumos iniciales, propuesta de idea con Hugo y formatos del expediente. */
async function Ideacion({ params }: { params: PageProps<"/proyectos/[id]/ideacion">["params"] }) {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const [proyecto, ideacion, aprobada, formatos, subidos, indice] = await Promise.all([
    obtenerProyectoPagina(id),
    obtenerUltimaIdeacion(id),
    obtenerIdeaAprobada(id),
    listarFormatos(id),
    originalesSubidos(),
    obtenerIndice(),
  ]);
  if (!proyecto) notFound();
  if (!etapaAlcanzada("ideacion", proyecto.estado)) redirect(rutaProyecto(proyecto));
  const mensajes = ideacion ? await listarMensajesIdeacion(ideacion.id) : [];

  const enIdeacion = proyecto.estado === "ideacion";
  const docs = documentosExpediente(proyecto);
  const biblioteca = indice.documentos.map((d) => ({ id: d.id, titulo: d.titulo, archivo: d.archivo }));
  const hayAprobada = Boolean(aprobada);
  const datos = aprobada?.perfil ? datosFormatos(proyecto, aprobada.perfil) : null;
  const diferidos = datos && aprobada?.perfil ? formatosDelProyecto(datos, aprobada.perfil, new Set(subidos.keys())).diferidos : [];
  const certificadosAparte = certificadosEnSeccionPropia(datos?.modalidad ?? proyecto.modalidad);

  const recienAprobada = ideacion?.estado === "aprobada" ? ideacion : null;
  const arrancandoFormatos = formatosArrancando(recienAprobada, formatos);
  const formatosTrabajando = arrancandoFormatos || formatosEnProceso(formatos);
  const ideaTrabajando = Boolean(
    ideacion && ideacionEnProceso(ideacion.estado) && ideacion.estado !== "esperando_respuestas" && !ideacionVencida(ideacion),
  );

  const pasoIdea = estadoPasoIdea(ideacion);
  const pasoFormatos = estadoPasoFormatos(hayAprobada, formatos, undefined, arrancandoFormatos);
  const detalleExpediente =
    docs.length === 0 ? "Opcional para empezar" : docs.length === 1 ? "1 documento cargado" : `${docs.length} documentos cargados`;

  return (
    <div className="space-y-5">
      {enIdeacion && (
        <AvisoIdeacion
          proyectoId={proyecto.id}
          listaParaEstructurar={hayAprobada}
          hayIdeacion={Boolean(ideacion)}
        />
      )}

      {proyecto.modalidad && <TarjetaElegibilidad proyecto={proyecto} />}

      <div>
        <PasoEtapa
          id="expediente"
          numero={1}
          titulo="Contexto e insumos"
          descripcion="Sube cartas, estudios o notas previas si ya los tienes. Hugo los lee antes de proponer la idea."
          estado={docs.length > 0 || Boolean(ideacion) ? "hecho" : "actual"}
          detalleEstado={detalleExpediente}
          plegable
          abiertoPorDefecto={!ideacion}
        >
          <ExpedienteProyecto clasificacionDisponible={clasificacionDisponible} proyectoId={proyecto.id} documentos={docs} drive={driveExpediente(proyecto)} />
        </PasoEtapa>

        <PasoEtapa
          id="idea"
          numero={2}
          titulo="Idea del proyecto"
          descripcion="Perfil MGA propuesto por Hugo, validado por un segundo agente y listo para tu revisión."
          estado={pasoIdea.estado}
          detalleEstado={pasoIdea.detalle}
          trabajando={ideaTrabajando}
        >
          <PanelIdea
            proyectoId={proyecto.id}
            ideacion={ideacion}
            mensajes={mensajes}
            editable={enIdeacion}
            documentos={docs}
            biblioteca={biblioteca}
          />
        </PasoEtapa>

        <PasoEtapa
          id="formatos"
          numero={3}
          titulo="Formatos del expediente"
          descripcion={certificadosAparte
            ? "Plantilla MGA, matriz de riesgos y carta que Hugo prepara a partir de la idea aprobada. Los certificados van en la sección Certificados."
            : "Plantilla MGA, matriz de riesgos, carta y certificados que Hugo prepara a partir de la idea aprobada."}
          estado={pasoFormatos.estado}
          detalleEstado={pasoFormatos.detalle}
          trabajando={formatosTrabajando}
          plegable={!hayAprobada}
          abiertoPorDefecto={hayAprobada}
          ultimo
        >
          <PanelFormatos
            proyectoId={proyecto.id}
            formatos={formatos}
            diferidos={diferidos}
            ideaAprobada={hayAprobada}
            arrancando={arrancandoFormatos}
            certificadosAparte={certificadosAparte}
            mostrarAccion={false}
          />
        </PasoEtapa>
      </div>
    </div>
  );
}

export default function IdeacionPage(props: PageProps<"/proyectos/[id]/ideacion">) {
  return (
    <Suspense fallback={<CargaEtapa etapa="ideacion" />}>
      <Ideacion params={props.params} />
    </Suspense>
  );
}
