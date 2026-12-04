import Image from "next/image";
import { FoldText } from "@/components/ui/fold-text";

/** Marco común de las pantallas de acceso. */
export function TarjetaAcceso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/logo.png" alt="Aliados Oxi" width={64} height={64} priority />
          <h1 className="text-xl font-semibold">
            <FoldText text={titulo} hoverRefold refoldRadius={60} />
          </h1>
          <p className="text-sm text-slate-500">Herramienta interna de Aliados Oxi</p>
        </div>
        {children}
      </div>
    </main>
  );
}
