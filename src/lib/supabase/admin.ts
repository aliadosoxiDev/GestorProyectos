import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/env";

/**
 * Cliente con la llave secreta: se salta RLS. Solo para tareas de servidor
 * sin usuario (pasos de Inngest, URLs firmadas de Storage). Nunca exponerlo.
 */
export function createAdminClient() {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
