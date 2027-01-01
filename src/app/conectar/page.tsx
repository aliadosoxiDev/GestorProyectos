import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TarjetaAcceso } from "@/features/auth/components/tarjeta-acceso";
import { permitirConexion, rechazarConexion } from "@/features/mcp/actions";
import { leerSolicitud } from "@/features/mcp/server/solicitud";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Conectar con Claude" };

const BOTON = "flex h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-semibold transition-colors";

async function Autorizacion({ searchParams }: { searchParams: PageProps<"/conectar">["searchParams"] }) {
  const usuario = await requireUser();
  const solicitud = await leerSolicitud((await searchParams).authorization_id);
  if (solicitud.tipo === "aprobada") redirect(solicitud.url);

  if (solicitud.tipo === "invalida") {
    return (
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Este enlace venció o no es válido. Vuelve a Claude, abre los conectores y pulsa Conectar otra vez.
      </p>
    );
  }

  return (
    <>
      <div className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        <p>
          <strong className="font-semibold text-slate-900 dark:text-slate-100">{solicitud.cliente}</strong> podrá leer todo lo de los proyectos, incluidos
          los chats del equipo, tus propios chats con Hugo y la biblioteca. Cuando se lo pidas, también podrá escribir a tu nombre: ideas, presupuesto, modelo MGA, certificados, archivos, notas, propuestas de alcance, y correcciones a la evaluación y al documento técnico. No podrá aprobar nada: eso lo hace una persona en la app.
        </p>
        <p>Lo que consultes pasará a tu cuenta de Claude. Conéctalo solo con la cuenta que usas para el trabajo.</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">Entraste como {usuario.email}.</p>
      </div>
      <form className="space-y-2">
        <input type="hidden" name="solicitud" value={solicitud.id} />
        <button formAction={permitirConexion} className={`${BOTON} bg-noche text-white hover:bg-noche/90 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white`}>
          Permitir
        </button>
        <button formAction={rechazarConexion} className={`${BOTON} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10`}>
          Cancelar
        </button>
      </form>
    </>
  );
}

/** A donde llega la persona al agregar a Hugo en Claude (`authorization_url_path` en Supabase). */
export default function ConectarPage(props: PageProps<"/conectar">) {
  return (
    <TarjetaAcceso titulo="Usa a Hugo desde Claude" subtitulo="Consulta tus proyectos sin salir de la conversación">
      <Suspense fallback={<p className="text-sm text-slate-500 dark:text-slate-400">Revisando la solicitud…</p>}>
        <Autorizacion searchParams={props.searchParams} />
      </Suspense>
    </TarjetaAcceso>
  );
}
