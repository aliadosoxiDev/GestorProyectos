import { FileCheckIcon, FolderOpenIcon, LayersIcon, LightbulbIcon, MessageCircleIcon, SparklesIcon, type LucideIcon } from "lucide-react";
import type { ProyectoReciente } from "@/features/proyectos/data/listar-proyectos-recientes";
import type { IdCarpeta } from "@/features/proyectos/domain/escritorio";
import type { Cambio } from "../domain/publicaciones";
import { AbrirLugar } from "./abrir-lugar";
import { EtiquetaTipo } from "./tipo-cambio";

/** El ícono dice de qué parte de la app se habla. El tipo de cambio va escrito. */
const ICONOS: Partial<Record<IdCarpeta | "proyecto", LucideIcon>> = {
  proyecto: MessageCircleIcon,
  idea: LightbulbIcon,
  expediente: FolderOpenIcon,
  mga: LayersIcon,
  certificados: FileCheckIcon,
};

/** Un cambio con su texto y su enlace a la vista. */
export function CambioDestacado({ cambio, proyectos, onAbrir }: { cambio: Cambio; proyectos: readonly ProyectoReciente[]; onAbrir?: () => void }) {
  const { lugar } = cambio;
  const Icono = (lugar && ICONOS[lugar === "proyecto" ? lugar : lugar.carpeta]) ?? SparklesIcon;
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary dark:text-azul-claro-marca">
        <Icono className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-x-3">
          <h3 className="text-sm font-semibold text-foreground">{cambio.titulo}</h3>
          <EtiquetaTipo tipo={cambio.tipo} />
        </div>
        <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{cambio.texto}</p>
        {lugar && <AbrirLugar lugar={lugar} cambio={cambio.titulo} proyectos={proyectos} onAbrir={onAbrir} />}
      </div>
    </li>
  );
}
