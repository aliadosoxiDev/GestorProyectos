import { Suspense } from "react";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { PanelEvaluacionEconomica } from "@/features/evaluacion-economica/components/panel-evaluacion";
import { obtenerAnalisisEconomico } from "@/features/evaluacion-economica/server/obtener-analisis";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Evaluación" };

/** Evaluación de la MGA: el flujo y los indicadores que se calculan con el modelo. */
async function Evaluacion({ params }: { params: PageProps<"/proyectos/[id]/mga/evaluacion">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("mga").piezas.find((p) => p.id === "evaluacion")!;
  const vista = await obtenerVistaModelo(proyecto.id);
  const analisis = await obtenerAnalisisEconomico(vista);
  return (
    <SeccionEtapa id="evaluacion" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "mga")} />
      {analisis ? (
        <PanelEvaluacionEconomica modulo="evaluacion" vista={vista} analisis={analisis} editable={modeloEditableEn(proyecto.estado)} />
      ) : (
        <SinEmpezar motivo="Se calcula con el modelo MGA, que se arma al aprobar la idea." />
      )}
    </SeccionEtapa>
  );
}

export default function PaginaEvaluacion(props: PageProps<"/proyectos/[id]/mga/evaluacion">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Evaluacion params={props.params} />
    </Suspense>
  );
}
