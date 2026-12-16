import { ArrowRight, FolderOpen, Lightbulb, PencilLine } from "lucide-react";
import { HaloHugo } from "@/components/hugo-identidad";
import { OrbeHugo } from "@/components/orbe-hugo";

export type Modo = "idea" | "expediente" | "manual";

const caminos = [
  {
    modo: "idea", icono: Lightbulb, titulo: "Tengo una idea", accion: "Empezar desde cero",
    texto: "Cuéntame qué problema quieres resolver. Juntos definiremos a quién afecta y hasta dónde llegará el proyecto.",
    color: "bg-orange-100 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300",
  },
  {
    modo: "expediente", icono: FolderOpen, titulo: "Ya tengo un proyecto en marcha", accion: "Compartir expediente",
    texto: "Revisaré tus documentos, prepararé la ficha con lo que encuentre y te preguntaré por lo que falte.",
    color: "bg-blue-100 text-blue-700 dark:bg-blue-400/15 dark:text-blue-300",
  },
] as const;

export function Bienvenida({ elegir, retomar, descartar }: { descartar: () => void; elegir: (modo: Modo) => void; retomar?: () => void }) {
  return (
    <section className="relative isolate mx-auto max-w-4xl rounded-[2rem] px-2 py-8 text-center sm:px-8 sm:py-12">
      <HaloHugo completo className="rounded-[2rem]" />
      <div className="mx-auto mb-5 size-16 drop-shadow-[0_8px_8px_rgb(59_130_246/0.18)]">
        <OrbeHugo className="inicial-hugo size-full" />
      </div>
      <h2 className="text-3xl font-semibold tracking-tight">¿Por dónde empezamos?</h2>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Soy Hugo. Te ayudaré a construir la ficha de tu proyecto, una pregunta a la vez.</p>
      {retomar && <div className="mt-5 flex flex-wrap items-center justify-center gap-3"><button onClick={retomar} className=" rounded-full bg-azul-marca px-5 py-2 text-sm font-medium text-white">Retomar borrador de este navegador</button><button className="text-xs underline" onClick={descartar}>Descartar borrador</button></div>}
      <div className="mt-9 grid gap-4 sm:grid-cols-2">
        {caminos.map(({ modo, icono: Icono, titulo, texto, accion, color }) => (
          <button key={modo} type="button" onClick={() => elegir(modo)}
            className="group flex flex-col items-start rounded-3xl border bg-white p-6 text-left shadow-sm transition hover:border-blue-400 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-blue-500 motion-safe:hover:-translate-y-1 sm:p-7 dark:bg-[#121824]">
            <span className={`mb-5 rounded-2xl p-3 ${color}`}><Icono size={24} /></span>
            <span className="text-lg font-semibold tracking-tight">{titulo}</span>
            <span className="mt-2 mb-6 text-sm leading-relaxed text-muted-foreground">{texto}</span>
            <span className="mt-auto flex items-center gap-2 text-sm font-semibold text-azul-marca dark:text-azul-claro-marca">
              {accion}<ArrowRight size={16} className="transition-transform motion-safe:group-hover:translate-x-1" />
            </span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => elegir("manual")} className="mt-7 inline-flex items-center gap-2 p-2 text-sm font-medium hover:underline">
        <PencilLine size={16} /> Llenar la ficha a mano
      </button>
    </section>
  );
}
