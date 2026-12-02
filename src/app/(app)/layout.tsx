import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { UsuarioActual } from "@/components/usuario-actual";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <Image src="/logo.png" alt="" width={28} height={28} />
            Gestor de Proyectos
          </Link>
          <Suspense>
            <UsuarioActual />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
    </>
  );
}
