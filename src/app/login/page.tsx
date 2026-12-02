import { Suspense } from "react";
import Link from "next/link";
import { entrar } from "./actions";
import { BotonGoogle } from "./boton-google";
import { FormularioAcceso } from "./formulario-acceso";
import { TarjetaAcceso } from "./tarjeta-acceso";

const ERRORES: Record<string, string> = {
  no_autorizado: "Tu cuenta no está autorizada para usar esta herramienta.",
  autenticacion: "No se pudo iniciar sesión o el enlace expiró. Intenta de nuevo.",
};

async function MensajeError({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  const mensaje = typeof error === "string" ? ERRORES[error] : undefined;
  if (!mensaje) return null;
  return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{mensaje}</p>;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <TarjetaAcceso titulo="Gestor de Proyectos">
      <Suspense>
        <MensajeError searchParams={props.searchParams} />
      </Suspense>
      <BotonGoogle />
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />o con tu correo<span className="h-px flex-1 bg-slate-200" />
      </div>
      <FormularioAcceso
        accion={entrar}
        boton="Entrar"
        enviando="Entrando…"
        campos={[
          { name: "correo", label: "Correo", type: "email", autoComplete: "email" },
          { name: "contrasena", label: "Contraseña", type: "password", autoComplete: "current-password" },
        ]}
      />
      <div className="flex justify-between text-sm">
        <Link href="/login/recuperar" className="text-slate-600 hover:underline">
          ¿Olvidaste tu contraseña?
        </Link>
        <Link href="/login/registro" className="font-medium text-slate-900 hover:underline">
          Crear cuenta
        </Link>
      </div>
    </TarjetaAcceso>
  );
}
