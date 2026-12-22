import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { PanelEvaluacionEconomica } from "@/features/evaluacion-economica/components/panel-evaluacion";
import { obtenerAnalisisEconomico } from "@/features/evaluacion-economica/server/obtener-analisis";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/features/proyectos/components/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Evaluación económica" };

/** El flujo, los indicadores y la financiación que se calculan con el modelo. */
async function EvaluacionEconomica({ params }: { params: PageProps<"/proyectos/[id]/mga/evaluacion-economica">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("mga").piezas.find((p) => p.id === "evaluacion-economica")!;
  const vista = await obtenerVistaModelo(proyecto.id);
  const analisis = await obtenerAnalisisEconomico(vista);
  return (
    <SeccionEtapa id="evaluacion-economica" titulo={titulo} descripcion={descripcion}>
      {analisis ? (
        <PanelEvaluacionEconomica vista={vista} analisis={analisis} editable={modeloEditableEn(proyecto.estado)} />
      ) : (
        <SinEmpezar motivo="Se calcula con el modelo MGA, que se arma al aprobar la idea." />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaEvaluacionEconomica(props: PageProps<"/proyectos/[id]/mga/evaluacion-economica">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <EvaluacionEconomica params={props.params} />
    </Suspense>
  );
}
