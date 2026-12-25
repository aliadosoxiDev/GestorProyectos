import { Suspense } from "react";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { CargaCuadricula, CuadriculaEscritorio } from "@/features/escritorio/components/cuadricula-escritorio";
import { TrabajosHugo } from "@/features/escritorio/components/trabajos-hugo";
import { cargarProyecto } from "@/features/escritorio/server/cargar-proyecto";
import { obtenerIdeacionPagina } from "@/features/escritorio/server/consultas-pagina";
import { obtenerCarpetas } from "@/features/escritorio/server/obtener-estados";
import { obtenerTrabajos } from "@/features/escritorio/server/obtener-trabajos";
import { AvisoIdeacion } from "@/features/ideacion/components/aviso-ideacion";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { PlazoRevision } from "@/features/proyectos/components/plazo-revision";
import { colorDe } from "@/features/proyectos/domain/colores";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Proyecto" };

/** La entrada del escritorio: lo que Hugo tiene en marcha, las carpetas del proyecto y en qué va cada una. */
async function Escritorio({ params }: { params: PageProps<"/proyectos/[id]">["params"] }) {
  await requireUser();
  const proyecto = await cargarProyecto(params);
  const enIdeacion = proyecto.estado === "ideacion";
  const [carpetas, trabajos, ideacion, aprobada] = await Promise.all([
    obtenerCarpetas(proyecto),
    obtenerTrabajos(proyecto),
    enIdeacion ? obtenerIdeacionPagina(proyecto.id) : undefined,
    enIdeacion ? obtenerIdeaAprobada(proyecto.id) : undefined,
  ]);
  const catalogo = catalogoDe(proyecto);

  return (
    <div className="space-y-5">
      <TrabajosHugo trabajos={trabajos} />
      {enIdeacion && <AvisoIdeacion proyectoId={proyecto.id} listaParaEstructurar={Boolean(aprobada)} hayIdeacion={Boolean(ideacion)} />}
      {proyecto.estado === "radicado" && proyecto.radicadoEn && catalogo && <PlazoRevision {...catalogo} radicadoEn={proyecto.radicadoEn} />}
      <CuadriculaEscritorio
        etiqueta="Carpetas del proyecto"
        color={colorDe(proyecto)}
        elementos={carpetas.map((c) => ({ ...c, href: rutaEscritorio(proyecto.id, c.id) }))}
      />
    </div>
  );
}

export default function PaginaEscritorio(props: PageProps<"/proyectos/[id]">) {
  return (
    <Suspense fallback={<CargaCuadricula />}>
      <Escritorio params={props.params} />
    </Suspense>
  );
}
