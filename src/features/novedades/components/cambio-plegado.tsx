import { ChevronDownIcon } from "lucide-react";
import type { ProyectoReciente } from "@/features/proyectos/data/listar-proyectos-recientes";
import type { Cambio } from "../domain/publicaciones";
import { AbrirLugar } from "./abrir-lugar";
import { EtiquetaTipo } from "./tipo-cambio";

/** Un cambio del que se lee el título. El texto y el enlace salen al abrirlo. */
export function CambioPlegado({ cambio, proyectos, onAbrir }: { cambio: Cambio; proyectos: readonly ProyectoReciente[]; onAbrir?: () => void }) {
  return (
    <li>
      <details className="group">
        <summary className="-mx-2 flex min-h-9 cursor-pointer items-center gap-x-3 rounded-lg px-2 py-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
          <span className="min-w-0 flex-1 text-sm text-foreground">{cambio.titulo}</span>
          <EtiquetaTipo tipo={cambio.tipo} />
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <div className="pt-0.5 pr-7 pb-2">
          <p className="text-sm text-pretty text-muted-foreground">{cambio.texto}</p>
          {cambio.lugar && <AbrirLugar lugar={cambio.lugar} cambio={cambio.titulo} proyectos={proyectos} onAbrir={onAbrir} />}
        </div>
      </details>
    </li>
  );
}
