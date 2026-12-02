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
      className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
    >
      {cargando ? "Redirigiendo…" : "Entrar con Google"}
    </button>
  );
}
