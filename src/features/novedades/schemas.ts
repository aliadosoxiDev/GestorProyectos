import { z } from "zod";
import { ULTIMA_PUBLICACION } from "./novedades";

/** Una pestaña no puede dar por visto algo que todavía no se publica. */
export const marcarVistasSchema = z.object({ numero: z.number().int().min(1).max(ULTIMA_PUBLICACION) });
