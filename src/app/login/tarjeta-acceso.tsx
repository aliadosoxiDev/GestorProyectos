import Image from "next/image";
import Link from "next/link";
import { SelectorTema } from "@/components/selector-tema";
import { OrbeOxia } from "@/components/ui/orbe-oxia";

type Props = {
  titulo: string;
  subtitulo?: string;
  children: React.ReactNode;
};

/** Marco común en pantalla dividida para las rutas de acceso. */
export function TarjetaAcceso({ titulo, subtitulo = "Herramienta interna de Aliados Oxi", children }: Props) {
  return (
    <main className="grid min-h-dvh w-full bg-slate-50 text-slate-900 lg:grid-cols-2 dark:bg-[#0b0f17] dark:text-slate-100">
      <section className="flex min-h-dvh flex-col justify-between px-6 py-5 sm:px-10 sm:py-7 lg:min-h-0 lg:px-12">
        <header className="flex items-center justify-between gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2.5 rounded-full py-1 pr-2 outline-none ring-ring/50 transition-opacity hover:opacity-85 focus-visible:ring-3"
          >
            <Image src="/logo.png" alt="Aliados Oxi" width={34} height={29} className="h-7 w-auto object-contain" priority />
            <span className="text-sm font-semibold tracking-tight">Aliados Oxi</span>
            <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-white/15" aria-hidden />
            <span className="hidden text-xs font-medium text-slate-500 sm:inline dark:text-slate-400">
              Gestor de Proyectos
            </span>
          </Link>
          <SelectorTema />
        </header>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-8 sm:py-10">
          <div className="mb-7 text-center">
            <h1 className="font-editorial text-[2.25rem] leading-[1.08] font-normal tracking-[-0.02em] text-slate-900 sm:text-[2.65rem] dark:text-slate-50">
              {titulo}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{subtitulo}</p>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7 dark:border-white/10 dark:bg-[#121824]">
            <div className="space-y-4">{children}</div>
          </div>
        </div>

        <footer className="text-center text-xs text-slate-400 dark:text-slate-500">
          Acceso exclusivo para cuentas autorizadas de Aliados Oxi
        </footer>
      </section>

      <aside className="hidden p-4 pl-0 lg:flex">
        <div className="relative flex-1 overflow-hidden rounded-3xl border border-slate-200/70 bg-[#0b1a2b] shadow-sm dark:border-white/10">
          <Image
            src="/login-editorial.jpg"
            alt="Especialista formulando un proyecto de inversión pública con planos y mapas territoriales"
            fill
            sizes="50vw"
            priority
            className="object-cover object-center"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071320]/85 via-[#071320]/15 to-transparent"
          />
          <div className="absolute inset-x-6 bottom-6 flex items-center gap-3.5 rounded-2xl border border-white/15 bg-[#071320]/55 px-4 py-3 backdrop-blur-md">
            <OrbeOxia className="size-8 shadow-md" />
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-medium tracking-wider text-celeste-marca uppercase">
                Obras por Impuestos
              </p>
              <p className="truncate text-sm font-medium text-white/95">
                Formulación MGA y revisión documental asistida por oxIA
              </p>
            </div>
          </div>
        </div>
      </aside>
    </main>
  );
}
