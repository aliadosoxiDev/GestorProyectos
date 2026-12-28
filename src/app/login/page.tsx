import { Suspense } from "react";
import Link from "next/link";
import { BotonGoogle } from "@/features/auth/components/boton-google";
import { FormularioAcceso } from "@/features/auth/components/formulario-acceso";
import { ReceptorEnlaceHash } from "@/features/auth/components/receptor-enlace-hash";
import { TarjetaAcceso } from "@/features/auth/components/tarjeta-acceso";
import { entrar } from "@/features/auth/actions";

const ERRORES: Record<string, string> = {
  no_autorizado: "Tu cuenta no está autorizada para usar esta herramienta.",
  autenticacion: "No se pudo iniciar sesión o el enlace expiró. Intenta de nuevo.",
  invitacion: "La invitación expiró o ya se usó. Pide una nueva a quien administra el Gestor.",
};

async function MensajeError({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  const mensaje = typeof error === "string" ? ERRORES[error] : undefined;
  if (!mensaje) return null;
  return (
    <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300">
      {mensaje}
    </p>
  );
}

/** A dónde volver después de entrar. La acción revisa que sea una ruta interna. */
async function CampoSiguiente({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { siguiente } = await searchParams;
  return typeof siguiente === "string" ? <input type="hidden" name="siguiente" value={siguiente} /> : null;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <TarjetaAcceso
      titulo="Formula cada proyecto con rigor"
      subtitulo="Gestor de Proyectos para inversión pública y Obras por Impuestos"
    >
      <Suspense>
        <MensajeError searchParams={props.searchParams} />
      </Suspense>
      <ReceptorEnlaceHash />
      <BotonGoogle />
      <div className="flex items-center gap-3 text-[11px] font-medium tracking-wider text-slate-400 uppercase dark:text-slate-500">
        <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
        <span>o con tu correo</span>
        <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
      </div>
      <FormularioAcceso
        accion={entrar}
        boton="Entrar con correo"
        enviando="Entrando…"
        campos={[
          {
            name: "correo",
            label: "Correo institucional",
            type: "email",
            autoComplete: "email",
            placeholder: "nombre@aliadosoxi.com",
          },
          {
            name: "contrasena",
            label: "Contraseña",
            type: "password",
            autoComplete: "current-password",
            placeholder: "Tu contraseña",
          },
        ]}
      >
        <Suspense>
          <CampoSiguiente searchParams={props.searchParams} />
        </Suspense>
      </FormularioAcceso>
      <div className="flex flex-col items-center gap-y-1.5 pt-1 text-xs sm:text-sm">
        <Link href="/login/recuperar" className="text-slate-500 transition-colors hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200">
          ¿Olvidaste tu contraseña?
        </Link>
        <p className="text-center text-slate-400 dark:text-slate-500">
          ¿Aún no tienes cuenta? El acceso es por invitación de quien administra el Gestor.
        </p>
        {/* Registro público deshabilitado (app interna). Para reactivarlo, descomentar este enlace, /login/registro y `registrarse`.
        <Link href="/login/registro" className="font-medium text-slate-900 hover:underline dark:text-slate-100">
          Crear cuenta
        </Link>
        */}
      </div>
    </TarjetaAcceso>
  );
}
