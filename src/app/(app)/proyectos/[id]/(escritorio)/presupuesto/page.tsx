import { Suspense } from "react";
import { AutoRefresco } from "@/components/estado/auto-refresco";
import { SinEmpezar } from "@/features/escritorio/components/sin-empezar";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { PanelPresupuesto } from "@/features/presupuesto/components/panel-presupuesto";
import { obtenerVistaPresupuesto } from "@/features/presupuesto/data/obtener-vista-presupuesto";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId, motivoSinEmpezar } from "@/features/proyectos/domain/escritorio";
import { AvisoVariosDepartamentos } from "@/features/proyectos/components/aviso-varios-departamentos";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Presupuesto y cronograma" };

/** El presupuesto y el cronograma que Hugo arma y el equipo corrige. */
async function Presupuesto({ params }: { params: PageProps<"/proyectos/[id]/presupuesto">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("presupuesto");
  const motivo = motivoSinEmpezar("presupuesto", proyecto.estado);
  const vista = await obtenerVistaPresupuesto(proyecto.id);
  // Una corrida de Hugo que se perdió se muestra como fallida, y no refresca la página para siempre.
  const fila = conEstadoVigente(vista.fila, new Date());

  return (
    <SeccionEtapa id="presupuesto" titulo={titulo} descripcion={descripcion}>
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "presupuesto")} />
      <AvisoVariosDepartamentos proyecto={proyecto} que="El presupuesto cotiza la entrega en" />
      <AutoRefresco activo={fila?.estado === "armando"} />
      {motivo ? <SinEmpezar motivo={motivo} /> : <PanelPresupuesto proyecto={proyecto} vista={{ ...vista, fila }} />}
    </SeccionEtapa>
  );
}

export default function PaginaPresupuesto(props: PageProps<"/proyectos/[id]/presupuesto">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Presupuesto params={props.params} />
    </Suspense>
  );
}
