"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MENSAJE_ENLACE_VENCIDO, leerFragmentoAuth } from "../fragmento";

type Estado = { tipo: "inactivo" } | { tipo: "procesando" } | { tipo: "error"; mensaje: string };

/**
 * Procesa los enlaces de Supabase que llegan con `#access_token=...` o `#error=...`
 * (plantillas por defecto sin SMTP propio) y abre la sesión en cookies antes de
 * redirigir a `/login/aceptar-invitacion` o `/login/nueva-contrasena`.
 */
export function ReceptorEnlaceHash() {
  const [estado, setEstado] = useState<Estado>({ tipo: "inactivo" });

  useEffect(() => {
    let activo = true;

    async function procesar() {
      const fragmento = leerFragmentoAuth(window.location.hash);
      if (fragmento.tipo === "ninguno") return;

      // Cede un microtask para que el setState no ocurra síncrono dentro del efecto
      // (regla react-hooks/set-state-in-effect). En desarrollo, StrictMode monta dos
      // veces: la primera pasada sale aquí sin tocar el hash. No quitar.
      await Promise.resolve();
      if (!activo) return;

      // Quita el token o el error de la barra y del historial antes de usarlo.
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);

      if (fragmento.tipo === "error") {
        setEstado({ tipo: "error", mensaje: fragmento.mensaje });
        return;
      }

      setEstado({ tipo: "procesando" });
      const supabase = createClient();
      const { error } = await supabase.auth.setSession({
        access_token: fragmento.accessToken,
        refresh_token: fragmento.refreshToken,
      });

      if (!activo) return;

      if (error) {
        setEstado({ tipo: "error", mensaje: MENSAJE_ENLACE_VENCIDO });
        return;
      }

      window.location.replace(fragmento.destino);
    }

    void procesar();
    return () => {
      activo = false;
    };
  }, []);

  if (estado.tipo === "procesando") {
    return (
      <p className="rounded-xl bg-slate-100 px-3.5 py-2.5 text-sm text-slate-700 dark:border dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200">
        Validando tu enlace de acceso…
      </p>
    );
  }

  if (estado.tipo === "error") {
    return (
      <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300">
        {estado.mensaje}
      </p>
    );
  }

  return null;
}
