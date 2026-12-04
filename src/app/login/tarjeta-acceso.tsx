import Image from "next/image";
import { SelectorTema } from "@/components/selector-tema";
import { FoldText } from "@/components/ui/fold-text";

/** Marco común de las pantallas de acceso. */
export function TarjetaAcceso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 items-center justify-center p-6">
      <div className="absolute top-4 right-4">
        <SelectorTema />
      </div>
      <div className="w-full max-w-sm space-y-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-[#121824]">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/logo.png" alt="Aliados Oxi" width={75} height={64} className="h-16 w-auto object-contain" priority />
          <h1 className="text-xl font-semibold">
            <FoldText text={titulo} hoverRefold refoldRadius={60} />
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Herramienta interna de Aliados Oxi</p>
        </div>
        {children}
      </div>
    </main>
  );
}
