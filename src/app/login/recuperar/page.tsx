import Link from "next/link";
import { recuperarContrasena } from "../actions";
import { FormularioAcceso } from "../formulario-acceso";
import { TarjetaAcceso } from "../tarjeta-acceso";

export default function RecuperarPage() {
  return (
    <TarjetaAcceso titulo="Recuperar contraseña">
      <p className="text-sm text-slate-600">Te enviaremos un enlace para crear una nueva contraseña.</p>
      <FormularioAcceso
        accion={recuperarContrasena}
        boton="Enviar enlace"
        enviando="Enviando…"
        campos={[{ name: "correo", label: "Correo", type: "email", autoComplete: "email" }]}
      />
      <p className="text-center text-sm">
        <Link href="/login" className="text-slate-600 hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </TarjetaAcceso>
  );
}
