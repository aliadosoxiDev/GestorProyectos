import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { cambiarContrasena } from "../actions";
import { FormularioAcceso } from "../formulario-acceso";
import { TarjetaAcceso } from "../tarjeta-acceso";

/** Destino del enlace de recuperación: el callback ya abrió la sesión. */
async function Formulario() {
  const usuario = await requireUser();
  return (
    <>
      <p className="text-sm text-slate-500 dark:text-slate-400">Elige una nueva contraseña para {usuario.email}.</p>
      <FormularioAcceso
        accion={cambiarContrasena}
        boton="Guardar contraseña"
        enviando="Guardando…"
        campos={[
          {
            name: "contrasena",
            label: "Nueva contraseña",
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
    </>
  );
}

export default function NuevaContrasenaPage() {
  return (
    <TarjetaAcceso titulo="Elige una nueva contraseña" subtitulo="Actualiza tu clave para volver al Gestor de Proyectos">
      <Suspense>
        <Formulario />
      </Suspense>
    </TarjetaAcceso>
  );
}
