import { CargaProyecto } from "@/features/proyectos/components/carga-proyecto";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { rutaProyecto } from "@/features/proyectos/domain/etapas";
import { requireUser } from "@/lib/auth";

/** El detalle no tiene página propia: lleva a la etapa en que va el proyecto. */
async function IrAEtapa({ params }: { params: PageProps<"/proyectos/[id]">["params"] }): Promise<never> {
  await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const estado = await obtenerEstadoProyecto(id);
  if (!estado) notFound();
  return redirect(rutaProyecto({ id, estado }));
}

export default function ProyectoPage(props: PageProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<CargaProyecto />}>
      <IrAEtapa params={props.params} />
    </Suspense>
  );
}
