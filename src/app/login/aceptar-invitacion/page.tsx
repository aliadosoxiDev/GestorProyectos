import { CargaAcceso } from "@/features/auth/components/carga-acceso";
import { Suspense } from "react";
import { FormularioAcceso } from "@/features/auth/components/formulario-acceso";
import { TarjetaAcceso } from "@/features/auth/components/tarjeta-acceso";
import { aceptarInvitacion } from "@/features/auth/actions";
import { requireUser } from "@/lib/auth";

/** Destino del enlace de invitación: `/auth/confirm` ya abrió la sesión. */
async function Formulario() {
  const usuario = await requireUser();
  return (
    <>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Tu cuenta es {usuario.email}. Elige tu nombre y la contraseña con la que vas a entrar.
      </p>
      <FormularioAcceso
        accion={aceptarInvitacion}
        boton="Crear mi contraseña"
        enviando="Guardando…"
        campos={[
          { name: "nombre", label: "Nombre completo", type: "text", autoComplete: "name", placeholder: "Tu nombre" },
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
    </>
  );
}

export default function AceptarInvitacionPage() {
  return (
    <TarjetaAcceso titulo="Bienvenido al equipo" subtitulo="Acepta la invitación al Gestor de Proyectos">
      <Suspense fallback={<CargaAcceso campos={3} />}>
        <Formulario />
      </Suspense>
    </TarjetaAcceso>
  );
}
