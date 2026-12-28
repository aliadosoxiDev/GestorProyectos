"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { clienteAutorizado } from "./server/solicitud";
import { solicitudSchema } from "./schemas";
import { createClient } from "@/lib/supabase/server";

const FALLO = "/conectar?error=1";

/** Conecta Claude con la cuenta de quien está en la pantalla, y vuelve a Claude. */
export async function permitirConexion(formData: FormData) {
  await requireUser();
  const id = solicitudSchema.safeParse(formData.get("solicitud"));
  if (!id.success) redirect(FALLO);
  const supabase = await createClient();
  // La pantalla ya lo revisó, pero esta acción se puede llamar sin pasar por ella.
  const { data: detalle } = await supabase.auth.oauth.getAuthorizationDetails(id.data);
  if (!detalle || !("authorization_id" in detalle) || !clienteAutorizado(detalle.client.id)) redirect(FALLO);
  const { data } = await supabase.auth.oauth.approveAuthorization(id.data, { skipBrowserRedirect: true });
  redirect(data?.redirect_url ?? FALLO);
}

/** Rechaza la conexión y vuelve a Claude, que muestra que no se autorizó. */
export async function rechazarConexion(formData: FormData) {
  await requireUser();
  const id = solicitudSchema.safeParse(formData.get("solicitud"));
  if (!id.success) redirect(FALLO);
  const supabase = await createClient();
  const { data } = await supabase.auth.oauth.denyAuthorization(id.data, { skipBrowserRedirect: true });
  redirect(data?.redirect_url ?? "/");
}
