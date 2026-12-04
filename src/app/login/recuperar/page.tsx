import Link from "next/link";
import { FormularioAcceso } from "@/features/auth/components/formulario-acceso";
import { TarjetaAcceso } from "@/features/auth/components/tarjeta-acceso";
import { recuperarContrasena } from "@/features/auth/actions";

export default function RecuperarPage() {
  return (
    <TarjetaAcceso titulo="Recupera tu acceso" subtitulo="Te enviaremos un enlace para crear una nueva contraseña">
      <FormularioAcceso
        accion={recuperarContrasena}
        boton="Enviar enlace"
        enviando="Enviando…"
        campos={[
          {
            name: "correo",
            label: "Correo institucional",
            type: "email",
            autoComplete: "email",
            placeholder: "nombre@aliadosoxi.com",
          },
        ]}
      />
      <p className="pt-1 text-center text-sm">
        <Link
          href="/login"
          className="text-slate-500 transition-colors hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
        >
          Volver a iniciar sesión
        </Link>
      </p>
    </TarjetaAcceso>
  );
}
