import { CargaAcceso } from "@/features/auth/components/carga-acceso";
import { Suspense } from "react";
import { FormularioAcceso } from "@/features/auth/components/formulario-acceso";
import { TarjetaAcceso } from "@/features/auth/components/tarjeta-acceso";
import { cambiarContrasena } from "@/features/auth/actions";
import { requireUser } from "@/lib/auth";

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
      <Suspense fallback={<CargaAcceso campos={2} />}>
        <Formulario />
      </Suspense>
    </TarjetaAcceso>
  );
}
