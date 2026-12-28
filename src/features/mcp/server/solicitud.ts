import "server-only";
import { env } from "@/env";
import { createClient } from "@/lib/supabase/server";
import { solicitudSchema } from "../schemas";

/** Solo se conectan los clientes registrados a mano y puestos en `MCP_CLIENTES`. */
export const clienteAutorizado = (id: string) => env.mcpClientes.includes(id.toLowerCase());

export type Solicitud = { tipo: "pendiente"; id: string; cliente: string } | { tipo: "aprobada"; url: string } | { tipo: "invalida" };

/** Lo que pide el enlace con que Claude abre /conectar. Se lee con la sesión de la persona. */
export async function leerSolicitud(id: unknown): Promise<Solicitud> {
  const valido = solicitudSchema.safeParse(id);
  if (!valido.success) return { tipo: "invalida" };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(valido.data);
  if (error || !data) return { tipo: "invalida" };
  // Ya la había aprobado antes: Supabase devuelve de una vez a dónde volver.
  if (!("authorization_id" in data)) return { tipo: "aprobada", url: data.redirect_url };
  if (!clienteAutorizado(data.client.id)) return { tipo: "invalida" };
  return { tipo: "pendiente", id: data.authorization_id, cliente: data.client.name };
}
