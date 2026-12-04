"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function BotonGoogle() {
  const [cargando, setCargando] = useState(false);

  async function entrar() {
    setCargando(true);
    const supabase = createClient();
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  }

  return (
    <button
      type="button"
      onClick={entrar}
      disabled={cargando}
      className="w-full rounded-full bg-noche px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-noche/90 disabled:opacity-60 dark:border dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15"
    >
      {cargando ? "Redirigiendo…" : "Entrar con Google"}
    </button>
  );
}
