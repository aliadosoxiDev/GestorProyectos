import { ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DatoParaCopiar } from "./dato-para-copiar";

const CONECTORES_DE_CLAUDE = "https://claude.ai/customize/connectors";

function Paso({ numero, titulo, texto, children }: { numero: number; titulo: string; texto: string; children?: ReactNode }) {
  return (
    <li className="flex gap-4 py-5 first:pt-0 last:pb-0">
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 tabular-nums dark:bg-white/10 dark:text-slate-200"
      >
        {numero}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="space-y-1">
          <h2 className="pt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{titulo}</h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{texto}</p>
        </div>
        {children}
      </div>
    </li>
  );
}

/** Cómo agregar a Hugo en Claude, con los dos datos que hay que pegar allá. */
export function PasosConexion({ url, cliente }: { url: string; cliente: string }) {
  return (
    <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:divide-white/10 dark:border-white/10 dark:bg-[#121824]">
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
    </ol>
  );
}
