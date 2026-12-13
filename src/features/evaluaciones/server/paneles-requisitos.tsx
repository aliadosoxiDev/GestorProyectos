import "server-only";
import { cache, Suspense, type ReactNode } from "react";
import { Filas, PanelCarga } from "@/components/ui/skeleton";
import { CATALOGOS, claveCatalogo, type Catalogo, type ClaveCatalogo } from "@/features/catalogos/catalogo";
import { requireUser } from "@/lib/auth";
import { listarRequisitos } from "../data/listar-requisitos";
import { RequisitosExpediente } from "../components/requisitos-expediente";

/** Los paneles de una misma petición comparten la consulta. */
const catalogos = cache(listarRequisitos);

async function Requisitos({ catalogo }: { catalogo: Catalogo }) {
  await requireUser();
  const clave = claveCatalogo(catalogo);
  return <RequisitosExpediente requisitos={(await catalogos()).filter((r) => claveCatalogo(r) === clave)} />;
}

/**
 * El panel de cada catálogo (modalidad, opción y fase) se arma en el servidor
 * y el asistente del proyecto muestra el del elegido.
 */
export const panelesRequisitos = Object.fromEntries(
  CATALOGOS.map((c) => [
    claveCatalogo(c),
    <Suspense key={claveCatalogo(c)} fallback={
      <PanelCarga className="divide-y">
        <Filas cantidad={1} icono />
        <div className="overflow-hidden lg:max-h-[min(28rem,calc(100vh-19rem))]">
          <Filas cantidad={8} />
        </div>
      </PanelCarga>
    }>
      <Requisitos catalogo={c} />
    </Suspense>,
  ]),
) as Record<ClaveCatalogo, ReactNode>;
