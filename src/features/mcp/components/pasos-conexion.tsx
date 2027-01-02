import { ExternalLinkIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DatoParaCopiar } from "@/components/ui/dato-para-copiar";
import { Paso, Pasos } from "@/components/ui/pasos";

const CONECTORES_DE_CLAUDE = "https://claude.ai/customize/connectors";

/** Cómo agregar a Hugo en Claude, con los dos datos que hay que pegar allá. */
export function PasosConexion({ url, cliente }: { url: string; cliente: string }) {
  return (
    <Pasos>
      <Paso numero={1} titulo="Abre los conectores de Claude" texto="Pulsa Agregar y elige Agregar conector personalizado.">
        <a href={CONECTORES_DE_CLAUDE} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
          Abrir Claude
          <ExternalLinkIcon aria-hidden />
          <span className="sr-only">en otra pestaña</span>
        </a>
      </Paso>
      <Paso numero={2} titulo="Pega la dirección" texto="Si Claude te pide un nombre, escribe Hugo.">
        <DatoParaCopiar nombre="la dirección" valor={url} />
      </Paso>
      <Paso numero={3} titulo="Pega el ID de cliente" texto="En la forma de iniciar sesión elige OAuth con tu propio cliente. Deja el secreto vacío.">
        <DatoParaCopiar nombre="el ID de cliente" valor={cliente} />
      </Paso>
      <Paso numero={4} titulo="Conecta y permite el acceso" texto="Entra con tu cuenta de esta app y pulsa Permitir. Para probar, pregúntale a Claude qué proyectos tienes." />
    </Pasos>
  );
}
