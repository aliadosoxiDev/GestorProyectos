import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { Lineas, PanelCarga } from "@/components/ui/skeleton";
import { PasosActualizar, PasosInstalar } from "@/features/cargue-mga/components/pasos-extension";
import { VERSION_EXTENSION } from "@/features/cargue-mga/server/paquete-extension";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Extensión para la MGA Web" };

async function Guia() {
  await requireUser();
  return (
    <>
      <PasosInstalar version={VERSION_EXTENSION} />
      <section id="actualizar" className="scroll-mt-6 space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Si ya la tienes y salió una versión nueva</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">La extensión te avisa al abrirla.</p>
        </div>
        <PasosActualizar />
      </section>
    </>
  );
}

function Cargando() {
  return (
    <div role="status">
      <span className="sr-only">Cargando los pasos</span>
      <PanelCarga className="space-y-6 rounded-xl p-5 sm:p-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <Lineas key={i} anchos={["40%", "85%"]} />
        ))}
      </PanelCarga>
    </div>
  );
}

/** La descarga y la guía de la extensión de Chrome (`extension/`). */
export default function ExtensionMgaPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex items-center gap-4">
        <Image src="/logo.png" alt="" width={40} height={34} className="h-9 w-auto shrink-0 object-contain" />
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Hugo para la MGA Web</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Una extensión de Chrome que escribe en la MGA lo que ya está en Hugo. Tú revisas y guardas.</p>
        </div>
      </div>
      <Suspense fallback={<Cargando />}>
        <Guia />
      </Suspense>
      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Está en prueba: solo funciona en la MGA de capacitación y solo llena la cadena de valor. No ve tu contraseña, no guarda y no presenta el proyecto.
      </p>
    </div>
  );
}
