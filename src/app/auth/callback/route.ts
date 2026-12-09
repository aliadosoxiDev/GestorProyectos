import { type NextRequest, NextResponse } from "next/server";
import { accesoDeCorreo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Retorno de Google OAuth y de los enlaces por correo (confirmación de cuenta y
 * recuperación de contraseña): intercambia el código por la sesión.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";
  // Evita redirecciones abiertas: solo rutas internas.
  const destino = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (!(await accesoDeCorreo(data.user?.email)).autorizado) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=no_autorizado`);
      }
      return NextResponse.redirect(`${origin}${destino}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=autenticacion`);
}
