import { FileUp, Lightbulb, UserCheck } from "lucide-react";
import Link from "next/link";

const PASOS = [
  { icono: Lightbulb, titulo: "Cuenta la idea", texto: "Un nombre tentativo y la necesidad que atiende bastan para empezar." },
  { icono: FileUp, titulo: "Sube lo que tengas", texto: "Hugo lee los documentos y arma una primera propuesta." },
  { icono: UserCheck, titulo: "Revisa y decide", texto: "Aquí verás lo que te espera y en qué va cada proyecto." },
];

/** La primera visita: qué va a pasar y por dónde se empieza. */
export function SinProyectos() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-10 pb-16 text-center">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Empieza con tu primer proyecto</h2>
        <p className="text-slate-600 dark:text-slate-300">Hugo te acompaña desde la idea hasta la radicación.</p>
      </div>
      <ol className="grid w-full gap-8 text-left sm:grid-cols-3 sm:text-center">
        {PASOS.map(({ icono: Icono, titulo, texto }) => (
          <li key={titulo} className="flex gap-4 sm:flex-col sm:items-center sm:gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-azul-marca dark:bg-azul-claro-marca/12 dark:text-azul-claro-marca">
              <Icono className="size-5" aria-hidden />
            </span>
            <span className="space-y-1">
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{titulo}</span>
              <span className="block text-sm text-slate-600 dark:text-slate-400">{texto}</span>
            </span>
          </li>
        ))}
      </ol>
      <Link
        href="/proyectos/nuevo"
        className="boton-marca px-6 py-2.5 text-sm font-semibold outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0f17]"
      >
        Crear el primer proyecto
      </Link>
    </div>
  );
}
