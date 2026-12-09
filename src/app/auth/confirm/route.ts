import { type NextRequest, NextResponse } from "next/server";
import { accesoDeCorreo } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Destino del enlace de invitación. La plantilla del correo
 * (`supabase/templates/invitacion.html`) apunta aquí con `token_hash`, que el
 * servidor sí puede leer: el enlace por defecto de Supabase devuelve la sesión
 * en el fragmento de la URL (`#access_token`), que nunca llega al servidor.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const tipo = searchParams.get("type");

  if (tokenHash && tipo === "invite") {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
    if (!error) {
      if (!(await accesoDeCorreo(data.user?.email)).autorizado) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=no_autorizado`);
      }
      return NextResponse.redirect(`${origin}/login/aceptar-invitacion`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=invitacion`);
}
