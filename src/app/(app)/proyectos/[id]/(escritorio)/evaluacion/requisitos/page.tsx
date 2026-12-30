import { Suspense } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { AvisoCambiosExpediente } from "@/features/evaluaciones/components/aviso-cambios-expediente";
import { PanelEvaluacion } from "@/features/evaluaciones/components/panel-evaluacion";
import { evaluacionEnProceso } from "@/features/evaluaciones/domain/estados";
import { cambiosDeLaEvaluacion, evaluacionDesactualizada } from "@/features/evaluaciones/domain/pasos";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Requisitos" };

/** El expediente contrastado con los requisitos de su modalidad. */
async function Requisitos({ params }: { params: PageProps<"/proyectos/[id]/evaluacion/requisitos">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("evaluacion").piezas.find((p) => p.id === "requisitos")!;
  const motivo = motivoSinEmpezar("evaluacion", proyecto.estado);
  const evaluacion = proyecto.evaluaciones[0];
  const evaluando = Boolean(evaluacion && evaluacionEnProceso(evaluacion.estado));
  const entrada = { documentos: proyecto.documentos, evaluacion };

  return (
    <SeccionEtapa id="requisitos" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "evaluacion")} />
      <AutoRefresco activo={evaluando} />
      {motivo ? (
        <SinEmpezar motivo={motivo} />
      ) : (
        <div className="space-y-3">
          {!evaluando && evaluacionDesactualizada(entrada) && <AvisoCambiosExpediente proyectoId={proyecto.id} cambios={cambiosDeLaEvaluacion(entrada)} />}
          <PanelEvaluacion
            proyectoId={proyecto.id}
            evaluacion={evaluacion}
            contexto={{ estado: proyecto.estado, origen: proyecto.origen }}
            tieneDocumentos={proyecto.documentos.length > 0}
          />
        </div>
      )}
    </SeccionEtapa>
  );
}

export default function PaginaRequisitos(props: PageProps<"/proyectos/[id]/evaluacion/requisitos">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Requisitos params={props.params} />
    </Suspense>
  );
}
