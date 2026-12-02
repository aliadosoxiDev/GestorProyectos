import { Suspense } from "react";
import Image from "next/image";
import { BotonGoogle } from "./boton-google";

const ERRORES: Record<string, string> = {
  no_autorizado: "Tu cuenta no está autorizada para usar esta herramienta.",
  autenticacion: "No se pudo iniciar sesión. Intenta de nuevo.",
};

async function MensajeError({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  const mensaje = typeof error === "string" ? ERRORES[error] : undefined;
  if (!mensaje) return null;
  return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{mensaje}</p>;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image src="/logo.png" alt="Aliados Oxi" width={64} height={64} priority />
          <h1 className="text-xl font-semibold">Gestor de Proyectos</h1>
          <p className="text-sm text-slate-500">Herramienta interna de Aliados Oxi</p>
        </div>
        <Suspense>
          <MensajeError searchParams={props.searchParams} />
        </Suspense>
        <BotonGoogle />
      </div>
    </main>
  );
}
