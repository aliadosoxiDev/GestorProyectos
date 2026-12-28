import { z } from "zod";

/** El `authorization_id` con que Supabase manda a la pantalla de autorización. */
export const solicitudSchema = z.string().regex(/^[\w-]{8,200}$/);
