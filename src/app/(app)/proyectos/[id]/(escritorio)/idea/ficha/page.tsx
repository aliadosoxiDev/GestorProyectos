import Link from "next/link";
import { Suspense } from "react";
import { Network } from "lucide-react";
import { AvisoAlcance } from "@/features/escritorio/components/aviso-alcance";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerAvisoAlcance } from "@/features/escritorio/server/obtener-aviso-alcance";
import { AvisoIdeacion } from "@/features/ideacion/components/aviso-ideacion";
import { PanelIdea } from "@/features/ideacion/components/panel-idea";
import { listarMensajesIdeacion } from "@/features/ideacion/data/listar-mensajes-ideacion";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { CargaEtapa } from "@/features/proyectos/components/carga-proyecto";
import { SeccionEtapa } from "@/components/layout/seccion-etapa";
import { buttonVariants } from "@/components/ui/button";
import { carpetaPorId, rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { documentosExpediente } from "@/features/expediente/server/documentos-expediente";
import { obtenerIndice } from "@/features/referencia/server/indice";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Ficha de la idea" };

/** La idea que propone Hugo, lista para que el equipo la revise. */
async function Ficha({ params }: { params: PageProps<"/proyectos/[id]/idea/ficha">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const { titulo, descripcion } = carpetaPorId("idea").piezas.find((p) => p.id === "ficha")!;
  const [ideacion, aprobada, indice] = await Promise.all([obtenerUltimaIdeacion(proyecto.id), obtenerIdeaAprobada(proyecto.id), obtenerIndice()]);
  const mensajes = ideacion ? await listarMensajesIdeacion(ideacion.id) : [];
  const enIdeacion = proyecto.estado === "ideacion";

  return (
    <SeccionEtapa
      id="idea"
      titulo={titulo}
      descripcion={descripcion}
      accion={
        aprobada && (
          <Link href={rutaEscritorio(proyecto.id, "mga", "arboles")} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Network aria-hidden="true" />
            Ver los árboles
          </Link>
        )
      }
    >
      <AvisoAlcance aviso={await obtenerAvisoAlcance(proyecto, "idea")} />
      {enIdeacion && <AvisoIdeacion proyectoId={proyecto.id} listaParaEstructurar={Boolean(aprobada)} hayIdeacion={Boolean(ideacion)} />}
      <PanelIdea
        proyectoId={proyecto.id}
        ideacion={ideacion}
        mensajes={mensajes}
        editable={enIdeacion}
        documentos={documentosExpediente(proyecto)}
        biblioteca={indice.documentos.map((d) => ({ id: d.id, titulo: d.titulo, archivo: d.archivo }))}
      />
    </SeccionEtapa>
  );
}

export default function PaginaFicha(props: PageProps<"/proyectos/[id]/idea/ficha">) {
  return (
    <Suspense fallback={<CargaEtapa />}>
      <Ficha params={props.params} />
    </Suspense>
  );
}
