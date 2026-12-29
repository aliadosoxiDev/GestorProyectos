import Link from "next/link";
import { Suspense } from "react";
import { Network } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { PanelModeloMga } from "@/features/mga/components/panel-modelo-mga";
import { modeloEditableEn } from "@/features/mga/domain/edicion";
import { obtenerVistaModelo } from "@/features/mga/server/obtener-vista-modelo";
import { costosDeCadena } from "@/features/presupuesto/domain/costos-cadena";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { carpetaPorId, rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Identificación" };

/** Identificación de la MGA: problema, participantes, población, objetivos y alternativas. */
async function Identificacion({ params }: { params: PageProps<"/proyectos/[id]/mga/identificacion">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("mga").piezas.find((p) => p.id === "identificacion")!;
  const vista = await obtenerVistaModelo(proyecto.id);
  const costos = vista.fila && vista.presupuesto ? costosDeCadena(vista.fila.modelo, vista.presupuesto) : null;
  return (
    <SeccionEtapa
      id="identificacion"
      titulo={titulo}
      descripcion={descripcion}
      accion={
        <Link href={rutaEscritorio(proyecto.id, "mga", "arboles")} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Network aria-hidden="true" />
          Ver los árboles
        </Link>
      }
    >
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "mga")} />
      <PanelModeloMga modulo="identificacion" proyectoId={proyecto.id} vista={vista} costos={costos} editable={modeloEditableEn(proyecto.estado)} />
    </SeccionEtapa>
  );
}

export default function PaginaIdentificacion(props: PageProps<"/proyectos/[id]/mga/identificacion">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Identificacion params={props.params} />
    </Suspense>
  );
}
