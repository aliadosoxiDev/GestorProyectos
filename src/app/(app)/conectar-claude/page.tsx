import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import { Suspense } from "react";
import { Lineas, PanelCarga } from "@/components/ui/skeleton";
import { env } from "@/env";
import { PasosConexion } from "@/features/mcp/components/pasos-conexion";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Conectar con Claude" };

async function Pasos() {
  await requireUser();
  // El primero de `MCP_CLIENTES` es el de Claude. Los demás, si hay, son de pruebas.
  const cliente = env.mcpClientes[0];
  if (!cliente) {
    return <p className="text-sm text-slate-600 dark:text-slate-400">La conexión con Claude todavía no está activa. Pídele a quien administra la app que la active.</p>;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const protocolo = h.get("x-forwarded-proto") ?? "http";
  return <PasosConexion url={`${protocolo}://${host}/api/mcp`} cliente={cliente} />;
}

function Cargando() {
  return (
    <div role="status">
      <span className="sr-only">Cargando los pasos</span>
      <PanelCarga className="space-y-6 rounded-xl p-5 sm:p-6">
        {[0, 1, 2, 3].map((i) => (
          <Lineas key={i} anchos={["40%", "85%"]} />
        ))}
      </PanelCarga>
    </div>
  );
}

/** La guía para agregar a Hugo en Claude. El permiso se da después en /conectar, a donde manda Claude. */
export default function ConectarClaudePage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div className="flex items-center gap-4">
        <Image src="/logos-ia/claude.svg" alt="Claude" width={40} height={40} unoptimized className="size-10 shrink-0" />
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Conecta a Hugo con Claude</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Consulta tus proyectos desde Claude. Se configura una sola vez.</p>
        </div>
      </div>
      <Suspense fallback={<Cargando />}>
        <Pasos />
      </Suspense>
      <div className="space-y-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        <p>Lo que consultes pasa a tu cuenta de Claude. Usa la del trabajo y revisa en su privacidad que tus conversaciones no se usen para entrenar modelos.</p>
        <p>Si tu empresa tiene un plan Team o Enterprise, quien lo administra agrega a Hugo una vez y tú solo pulsas Conectar.</p>
      </div>
    </div>
  );
}
