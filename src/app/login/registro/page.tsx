import Link from "next/link";
import { registrarse } from "../actions";
import { FormularioAcceso } from "../formulario-acceso";
import { TarjetaAcceso } from "../tarjeta-acceso";

export default function RegistroPage() {
  return (
    <TarjetaAcceso titulo="Crear cuenta">
      <FormularioAcceso
        accion={registrarse}
        boton="Crear cuenta"
        enviando="Creando…"
        campos={[
          { name: "nombre", label: "Nombre", type: "text", autoComplete: "name" },
          { name: "correo", label: "Correo", type: "email", autoComplete: "email" },
          { name: "contrasena", label: "Contraseña", type: "password", autoComplete: "new-password" },
          { name: "confirmacion", label: "Confirmar contraseña", type: "password", autoComplete: "new-password" },
        ]}
      />
      <p className="text-center text-sm text-slate-600 dark:text-slate-400">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-medium text-slate-900 hover:underline dark:text-slate-100">
          Inicia sesión
        </Link>
      </p>
    </TarjetaAcceso>
  );
}
