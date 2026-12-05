import { redirect } from "next/navigation";

/** Registro público deshabilitado (app interna): redirige a /login. */
export default function RegistroPage() {
  redirect("/login");
}

/*
import Link from "next/link";
import { FormularioAcceso } from "@/features/auth/components/formulario-acceso";
import { TarjetaAcceso } from "@/features/auth/components/tarjeta-acceso";
import { registrarse } from "@/features/auth/actions";

export default function RegistroPage() {
  return (
    <TarjetaAcceso titulo="Crea tu cuenta" subtitulo="Acceso interno para el equipo de Aliados Oxi">
      <FormularioAcceso
        accion={registrarse}
        boton="Crear cuenta"
        enviando="Creando…"
        campos={[
          { name: "nombre", label: "Nombre completo", type: "text", autoComplete: "name", placeholder: "Tu nombre" },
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
            autoComplete: "new-password",
            placeholder: "Mínimo 8 caracteres",
          },
          {
            name: "confirmacion",
            label: "Confirmar contraseña",
            type: "password",
            autoComplete: "new-password",
            placeholder: "Repite tu contraseña",
          },
        ]}
      />
      <p className="pt-1 text-center text-sm text-slate-500 dark:text-slate-400">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-medium text-slate-900 hover:underline dark:text-slate-100">
          Inicia sesión
        </Link>
      </p>
    </TarjetaAcceso>
  );
}
*/
